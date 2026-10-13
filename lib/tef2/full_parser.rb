# frozen_string_literal: true

module Tef2
  # TEF2 parser ported from TuxGuitar's TEInputStream and TESongParser.
  # Component positions are kept in TEF ticks (256 ticks per quarter note).
  class FullParser
    HEADER_SIZE = 258
    COMPONENT_SIZE = 6
    # Files from an earlier TablEdit (layout byte 205 below TEF2's 3) keep 4-byte
    # components: position, fret and effect, duration and dynamic, with 16
    # position units per quarter note rather than 64.
    EARLY_COMPONENT_SIZE = 4
    EARLY_POSITION_UNITS_PER_QUARTER = 16
    LAYOUT_BYTE = 205
    TEF2_LAYOUT = 3
    TRACK_RECORD_SIZE = 50
    BANJO_PROGRAM = 105
    # General MIDI's basses (programs from 0).
    BASS_PROGRAMS = 32..39
    MAX_MEASURES = 512
    MAX_STRINGS = 128
    MAX_COMPONENTS = 32_768
    MAX_FILE_SIZE = 100_000
    MIN_FILE_SIZE = 258
    TEF2_TICKS_PER_QUARTER = 256
    TEF2_POSITION_UNITS_PER_QUARTER = 64

    class Invalid < StandardError; end

    TYPE_TIME_SIG_CHANGE = 27
    TYPE_CHORD = 28
    TYPE_TEXT = 29
    TYPE_ENDING = 30
    TYPE_ENDING_ALT = 94
    TYPE_TEMPO_CHANGE = 254

    def self.parse(bytes)
      bytes = bytes.bytes if bytes.is_a?(String)
      validate_header!(bytes)

      header = parse_header(bytes)
      tail = parse_tail(bytes, header)
      # Earlier files may leave the header's string count at 0; their track
      # records still give each instrument's strings.
      header[:strings] = tail[:tracks].sum { |candidate| candidate[:tuning].length } if header[:strings].zero?
      raise Invalid, "Invalid string count: 0" if header[:strings].zero?
      # A file may hold several instruments (banjo, guitar, bass, …) whose
      # strings are numbered one after another. One is the banjo part (see
      # banjo_instrument); the others' notes are split off before chords are
      # grouped, so they neither join nor lengthen banjo chords.
      # A file with no five-string instrument (a tenor banjo or guitar tab)
      # has its first instrument as the main part.
      pitched = tail[:tracks].reject { |candidate| candidate[:percussion] || candidate[:tuning].to_a.empty? }
      track = banjo_instrument(pitched, strings: ->(candidate) { candidate[:tuning].length }, program: ->(candidate) { candidate[:instrument] }) || pitched.first
      raise Invalid, "TEF2 does not contain a fretted instrument track" unless track

      strings = track[:tuning].length
      first_string = tail[:tracks].take_while { |candidate| !candidate.equal?(track) }.sum { |candidate| candidate[:tuning].length }
      banjo = first_string...(first_string + strings)
      others = tail[:tracks].reject { |candidate| candidate.equal?(track) }
      components = parse_components(bytes, header, banjo: banjo)
      on_banjo = ->(item) { item.merge(string: banjo.cover?(item[:string]) ? item[:string] - first_string : 0) }
      notes = components[:notes]
      other_notes = components[:other_notes] || []
      signatures = measure_signatures(header, components[:time_sig_changes])
      # The other instruments' notes, each on its own strings. A percussion
      # track's lines are drums: TablEdit plays a hit at the line's tuning
      # plus its fret, an octave down (checked against 25 hit pairs in the
      # MIDI TablEdit exported with the Banjo Hangout files), so its part is
      # tuned an octave down and plays on the drum channel.
      other_parts = others.reject { |other| other[:tuning].to_a.empty? }.map do |other|
        start = tail[:tracks].take_while { |candidate| !candidate.equal?(other) }.sum { |candidate| candidate[:tuning].length }
        part_notes = other_notes.select { |note| note[:string].between?(start, start + other[:tuning].length - 1) }
          .map { |note| note.merge(string: note[:string] - start) }
        assign_chord_durations(part_notes)
        infer_annotation_durations(part_notes, signatures)
        tuning = other[:percussion] ? other[:tuning].map { |pitch| pitch - 12 } : other[:tuning]
        other.merge(strings: other[:tuning].length, first_string: start, tuning: tuning, notes: part_notes, instrument_index: tail[:tracks].index { |candidate| candidate.equal?(other) })
      end

      text_values = tail[:texts]
      text_markers = components[:texts]
      # A text or chord marker sits on one of an instrument's strings, in the
      # shared numbering: it belongs to that instrument's part. One on no
      # instrument's strings stays with the main part.
      owner_part = ->(marker) { other_parts.index { |other| (other[:first_string]...(other[:first_string] + other[:strings])).cover?(marker[:string]) } }
      text_of = ->(marker) { text_values[marker[:text_id]].to_s.delete_prefix("\0").strip }
      chord_of = lambda do |component, first, count|
        definition = tail[:chords][component[:chord_id]]
        next unless definition

        component.merge(name: definition[:name], strings: definition[:strings].drop(first).first(count), first_fret: definition[:first_fret])
      end
      texts = if text_markers.any?
        text_markers.filter_map do |marker|
          value = text_of.(marker)
          next if value.empty? || owner_part.(marker)

          on_banjo.(marker).merge(text: value, anchored: true)
        end
      else
        text_values.filter_map do |text|
          value = text.to_s.delete_prefix("\0").strip
          next if value.empty?

          { measure: 0, position: 0, text: value, type: :text, anchored: false }
        end
      end
      chords = components[:chords].filter_map do |component|
        next if owner_part.(component)

        chord = chord_of.(component, first_string, strings)
        chord && on_banjo.(chord)
      end
      other_parts = other_parts.each_with_index.map do |other, index|
        other_texts = text_markers.filter_map do |marker|
          value = text_of.(marker)
          next if value.empty? || owner_part.(marker) != index

          marker.merge(string: marker[:string] - other[:first_string], text: value, anchored: true)
        end
        other_chords = components[:chords].filter_map do |component|
          next unless owner_part.(component) == index

          chord = chord_of.(component, other[:first_string], other[:strings])
          chord&.merge(string: chord[:string] - other[:first_string])
        end
        other.merge(texts: other_texts, chords: other_chords)
      end

      {
        measures: header[:measures],
        time_signature: header[:time_signature],
        measure_signatures: measure_signatures(header, components[:time_sig_changes]),
        tempo: header[:tempo],
        strings: strings,
        no_banjo: strings != 5,
        tracks: header[:tracks],
        component_count: header[:component_count],
        tuning: track[:tuning],
        track_data: [ track ],
        other_instruments: others.map { |other| other[:name].to_s.strip.empty? ? "#{other[:tuning].length}-string instrument" : other[:name].strip },
        other_instrument_notes: other_notes.length,
        other_parts: other_parts,
        instrument_index: tail[:tracks].index { |candidate| candidate.equal?(track) },
        notes: notes,
        chords: chords,
        tempo_changes: components[:tempo_changes],
        time_sig_changes: components[:time_sig_changes],
        endings: components[:endings],
        tef2_marks: components[:marks],
        repeats: tail[:repeats],
        texts: texts,
        lyrics_text: tail[:lyrics_text],
        percussions: tail[:percussions],
        rhythms: tail[:rhythms],
        annotations: components[:annotations]
      }
    end

    # The instrument that is the banjo part: the five-string one with a
    # banjo's sound, else the first five-string one that is not a bass (a
    # melody line may come first with a fiddle or clarinet sound).
    def self.banjo_instrument(instruments, strings:, program:)
      five = instruments.select { |candidate| strings.(candidate) == 5 && !BASS_PROGRAMS.cover?(program.(candidate).to_i) }
      five.find { |candidate| program.(candidate) == BANJO_PROGRAM } || five.first
    end

    def self.validate_header!(bytes)
      raise Invalid, "File too small (#{bytes.length} bytes, minimum #{MIN_FILE_SIZE})" if bytes.length < MIN_FILE_SIZE
      raise Invalid, "File too large (#{bytes.length} bytes, maximum #{MAX_FILE_SIZE})" if bytes.length > MAX_FILE_SIZE

      measures = header_measures(bytes)
      raise Invalid, "Invalid measure count: #{measures} (expected 1–#{MAX_MEASURES})" unless (1..MAX_MEASURES).cover?(measures)
      numerator = bytes[202]
      denominator = bytes[204]
      raise Invalid, "Invalid time signature numerator: #{numerator}" unless (1..32).cover?(numerator)
      raise Invalid, "Invalid time signature denominator: #{denominator}" unless [ 1, 2, 4, 8, 16, 32 ].include?(denominator)
      # The string count covers every instrument in the file.
      strings_valid = (1..MAX_STRINGS).cover?(bytes[240]) || (early_layout?(bytes) && bytes[240].zero?)
      raise Invalid, "Invalid string count: #{bytes[240]}" unless strings_valid

      count = component_count(bytes)
      raise Invalid, "Invalid component count: #{count} (expected 1–#{MAX_COMPONENTS})" unless (1..MAX_COMPONENTS).cover?(count)

      expected_min_size = HEADER_SIZE + count * component_size(bytes)
      raise Invalid, "Truncated file: #{bytes.length} bytes, need at least #{expected_min_size}" unless bytes.length >= expected_min_size
    end

    def self.parse_header(bytes)
      {
        measures: header_measures(bytes),
        time_signature: { numerator: bytes[202], denominator: bytes[204] },
        tempo: bytes[220] | (bytes[221] << 8),
        strings: bytes[240],
        tracks: bytes[241] + 1,
        repeats: bytes[222],
        texts: bytes[228],
        percussions: bytes[234],
        rhythms: bytes[235],
        chords: bytes[236],
        has_notes: bytes[238] > 0,
        component_count: component_count(bytes),
        early: early_layout?(bytes),
        component_size: component_size(bytes)
      }
    end

    def self.early_layout?(bytes)
      bytes[LAYOUT_BYTE] < TEF2_LAYOUT
    end

    def self.component_size(bytes)
      early_layout?(bytes) ? EARLY_COMPONENT_SIZE : COMPONENT_SIZE
    end

    def self.parse_components(bytes, header, banjo: nil)
      count = header[:component_count]
      strings = header[:strings]
      time_sig = header[:time_signature]
      early = header[:early]
      size = header[:component_size] || COMPONENT_SIZE
      units_per_quarter = early ? EARLY_POSITION_UNITS_PER_QUARTER : TEF2_POSITION_UNITS_PER_QUARTER
      # Position units in one string's line of a measure.
      ticks_per_beat = units_per_quarter * 4 * time_sig[:numerator] / time_sig[:denominator]
      component_measure_divisor = ticks_per_beat * strings

      notes = []
      chords = []
      tempo_changes = []
      time_sig_changes = []
      endings = []
      marks = []
      texts = []
      annotations = {}
      measure_base = 0
      previous_measure = 0
      position_offset = 0
      offset_measure = nil

      (0...count).each do |index|
        offset = HEADER_SIZE + index * size
        raise Invalid, "Truncated TEF2 component table" if offset + size > bytes.length

        b0, b1, b2, b3, b4, b5 = bytes[offset, size]
        # An earlier file's fret byte carries the primary effect in its top
        # three bits (1 hammer-on, 2 pull-off, 6 harmonic, as in effect1),
        # with no annotation, grace or secondary effect.
        if early
          b4 = (1..25).cover?(b2 & 0x1F) ? b2 >> 5 : 0
          b2 &= 0x1F
          b5 = 0
        end
        candidate_position = b0 + ((measure_base + b1) * 256)
        candidate_measure = candidate_position / component_measure_divisor

        if candidate_measure < previous_measure
          measure_base += 256
          candidate_position = b0 + ((measure_base + b1) * 256)
          candidate_measure = candidate_position / component_measure_divisor
        end

        raw_position = candidate_position % ticks_per_beat
        string = (candidate_position / ticks_per_beat) % strings
        measure = candidate_position / ticks_per_beat / strings
        # A time signature change shortens only its own measure; later
        # measures keep their full layout (the offset used to carry on and
        # pull their notes to negative positions).
        position = raw_position - (measure == offset_measure ? position_offset : 0)
        position *= TEF2_TICKS_PER_QUARTER / units_per_quarter
        previous_measure = measure

        fret_code = b2 & 0x1F
        if (1..25).cover?(fret_code)
          # A note component is laid out as fret and flags, duration and
          # dynamic, primary effect, then b5. The fret byte's flags say what
          # b5 holds: 0x20 an annotation value (it does not replace b3's
          # duration code), 0x40 a grace note laid out like TablEdit 3's (grace
          # effect in the top 3 bits, its fret in the low 5; TablEdit's own
          # TEF3 save of the same files agrees), 0x80 the secondary effect and
          # the combination effect, low and high nibble as in TablEdit 3
          # (printed tabs show 5 brush, 6 harmonic, 9 parentheses, 10 dead).
          annotation = (b2 & 0x20) != 0 ? b5 : nil
          grace = (b2 & 0x40) != 0 && !annotation
          effects = (b2 & 0x80) != 0 && !annotation && !grace
          duration_code = b3 & 0x1F
          effect1 = b4
          effect2 = annotation || grace ? 0 : (effects ? b5 & 0x0F : b5)
          effect3 = effects ? b5 >> 4 : 0

          note_index = notes.length
          notes << {
            index: note_index,
            component_index: index,
            measure: measure,
            position: position,
            string: string,
            fret: fret_code - 1,
            # A few files set bit 6 or 7 on top of the effect (66 = 64 + 2 on
            # Belle of Lexington's printed hammer-ons); the technique is the
            # effect without them. The full value stays in effect1.
            technique: effect1 & 0x3F,
            effect1: effect1,
            effect2: effect2,
            effect3: effect3,
            tef2_duration: duration_ticks(duration_code),
            duration_code: duration_code,
            tuplet: tuplet_duration?(duration_code),
            dynamic: b3 >> 5,
            annotation: annotation,
            grace: grace,
            grace_note_fret: grace ? b5 & 0x1F : 0,
            grace_note_effect: grace ? b5 >> 5 : 0
          }
          annotations[note_index] = annotation if annotation
        elsif early
          # Chords and texts are laid out as in TEF2. Other kinds are not
          # known: the only file with type 254 has several a measure (62,
          # 24, 80, 70 over and over), unlike TEF2's tempo changes.
          case b2
          when TYPE_CHORD then chords << { measure: measure, position: position, string: string, chord_id: b3, type: :chord }
          when TYPE_TEXT then texts << { measure: measure, position: position, string: string, text_id: b3, type: :text, below: false }
          end
        elsif (b2 & 0x1F) == TYPE_TIME_SIG_CHANGE
          denominator = (2**(b2 >> 5)) / 2
          numerator = ((ticks_per_beat / 4 - (b3 & 0xFF)) * denominator) / 64
          time_sig_changes << {
            measure: measure,
            position: position,
            numerator: numerator,
            denominator: denominator,
            type: :time_sig_change
          }
          position_offset = (b3 & 0xFF) * 4
          offset_measure = measure
        elsif (b2 & 0x1F) == TYPE_CHORD
          chords << { measure: measure, position: position, string: string, chord_id: b3, type: :chord }
        elsif (b2 & 0x1F) == TYPE_TEXT
          # Byte 4 bit 5 anchors the text below the tablature; without it
          # TablEdit prints the text above (checked on 300 corpus texts).
          texts << { measure: measure, position: position, string: string, text_id: b3, type: :text, below: (b4 & 0x20) != 0 }
        elsif b2 == TYPE_TEMPO_CHANGE
          tempo_changes << { measure: measure, position: position, tempo: (b4 << 8) | b3, type: :tempo_change }
        elsif b2 == TYPE_ENDING_ALT || (b2 & 0x1F) == TYPE_ENDING
          # Kept as written too: repeat signs, fingering marks on strings
          # with no note (62) and other marks, for TEF2 export.
          marks << { measure: measure, position: position, string: string, bytes: [ b2, b3, b4, b5 ] }
          flags = b2 == TYPE_ENDING_ALT ? b4 : 0
          endings << {
            measure: measure,
            position: position,
            ending_type: b2,
            ending_number: flags & 0x07,
            is_open: (flags & 0x40) != 0,
            is_close: (flags & 0x80) != 0,
            type: :ending
          }
        end
      end

      # Other instruments' notes keep their strings in the shared numbering;
      # parse splits them by instrument.
      other_notes = []
      if banjo
        kept, other_notes = notes.partition { |note| banjo.cover?(note[:string]) }
        notes = kept.map { |note| note.merge(string: note[:string] - banjo.first) }
      end
      notes = assign_chord_durations(notes)
      infer_annotation_durations(notes, measure_signatures(header, time_sig_changes))
      { notes: notes, chords: chords, texts: texts, tempo_changes: tempo_changes, time_sig_changes: time_sig_changes,
        endings: endings, marks: marks, annotations: annotations, other_notes: other_notes }
    end

    def self.measure_signatures(header, changes)
      signatures = Array.new(header[:measures], header[:time_signature].dup)
      changes.each do |change|
        next unless signatures[change[:measure]] && change[:numerator].positive? && change[:denominator].positive?

        signatures[change[:measure]] = {
          numerator: change[:numerator],
          denominator: change[:denominator]
        }
      end
      signatures
    end

    def self.duration_ticks(code)
      special_dotted = [ 20, 23, 26, 29 ].include?(code)
      special_triplet = [ 21, 24, 27, 30 ].include?(code)
      value = if special_dotted
                 16
      elsif special_triplet
                 64
      else
                 normalized = code > 18 ? code - 18 : code
                 base = 1
                 base *= 2 while normalized >= 3 && (normalized -= 3)
                 base *= 2 if normalized == 1
                 base
      end

      ticks = (TEF2_TICKS_PER_QUARTER * 4.0 / value)
      if code == 31
        ticks *= 1.5
      elsif code > 18 && !special_dotted && !special_triplet
        ticks *= 1.75
      elsif code % 3 == 1
        ticks *= 1.5
      elsif code % 3 == 2
        ticks *= 2.0 / 3.0
      end
      [ ticks.round, 1 ].max
    end

    # The code TEF2 export writes for a length: the nearest code, a tuplet
    # one for a note in a tuplet, the lowest of equals.
    def self.duration_code_for(ticks, tuplet: false)
      (0..31).select { |code| tuplet_duration?(code) == tuplet }.min_by { |code| [ (duration_ticks(code) - ticks.to_i).abs, code ] }
    end

    def self.tuplet_duration?(code)
      code % 3 == 2 && ![ 20, 23, 26, 29 ].include?(code)
    end

    def self.assign_chord_durations(notes)
      notes.group_by { |note| [ note[:measure], note[:position] ] }.each_value do |group|
        next if group.length <= 1

        duration = group.map { |note| note[:tef2_duration] }.max
        primary = group.find { |note| note[:tef2_duration] == duration } || group.first
        group.each do |note|
          note[:tef2_duration] = duration
          note[:is_chord] = note != primary
        end
      end
      notes
    end

    def self.infer_annotation_durations(notes, signatures)
      notes.group_by { |note| note[:measure] }.each do |measure, measure_notes|
        onsets = measure_notes.map { |note| note[:position] }.uniq.sort
        signature = signatures[measure] || signatures.last
        measure_end = TEF2_TICKS_PER_QUARTER * 4 * signature[:numerator] / signature[:denominator]
        measure_notes.each do |note|
          next unless note[:annotation]

          next_onset = onsets.find { |onset| onset > note[:position] }
          note[:tef2_duration] = (next_onset || measure_end) - note[:position]
        end
      end
    end

    def self.parse_tail(bytes, header)
      offset = HEADER_SIZE + header[:component_count] * (header[:component_size] || COMPONENT_SIZE)
      repeats = []
      header[:repeats].times do
        raise Invalid, "Truncated TEF2 repeat table" if offset + 2 > bytes.length
        repeats << { start: bytes[offset], length: bytes[offset + 1] }
        offset += 2
      end

      texts = []
      header[:texts].times do
        if header[:early]
          # An earlier file's text is a 2-byte length, then the text and its
          # null.
          length = read_short(bytes, offset) if offset + 2 <= bytes.length
          raise Invalid, "Truncated TEF2 text table" unless length && offset + 2 + length <= bytes.length
          texts << decode_text(bytes[offset + 2, length]).delete_suffix("\0")
          offset += 2 + length
          next
        end
        length = bytes[offset]
        raise Invalid, "Truncated TEF2 text table" unless length && offset + length + 2 <= bytes.length
        offset += 1
        texts << decode_text(bytes[offset, length])
        offset += length + 1
      end

      if header[:percussions].positive?
        # An earlier file's drum patterns are 76 bytes, ending in a 12-byte name.
        record = header[:early] ? 76 : 96 + 8 + 1 + 1 + 2
        offset += header[:percussions] * record + header[:measures]
      end

      chords = []
      header[:chords].times do
        raise Invalid, "Truncated TEF2 chord table" unless offset + 32 <= bytes.length
        record = bytes[offset, 32]
        strings = record[0, 14].map do |value|
          value == 0xFF ? -1 : value
        end
        name = decode_text(record[14, 16]).split("\0", 2).first.to_s.strip
        chords << { name: name, strings: strings, first_fret: 1 }
        offset += 32
      end

      if header[:rhythms].positive?
        offset += header[:rhythms] * (96 + 8 + 1 + 2 + 1) + header[:measures]
      end

      if header[:has_notes]
        length = read_short(bytes, offset) if offset + 2 <= bytes.length
        raise Invalid, "Truncated TEF2 free-text block" unless length && offset + 2 + length <= bytes.length
        offset += 2 + length
        lyrics_text = decode_text(bytes[offset - length, length]).delete("\0")
      end

      # Some earlier files end before any track record; their header holds
      # the instruments instead.
      return { repeats: repeats, texts: texts, lyrics_text: lyrics_text, percussions: [], chords: chords, rhythms: [], tracks: early_header_tracks(bytes) } if header[:early] && offset + TRACK_RECORD_SIZE > bytes.length

      tracks = []
      header[:tracks].times do
        record = offset
        string_count = bytes[offset]
        raise Invalid, "Truncated TEF2 track record" unless string_count
        offset += 1 + 5
        percussion_marker = bytes[offset]
        offset += 2
        instrument = bytes[offset]
        offset += 4
        capo = bytes[offset]
        offset += 2
        clef_type = bytes[offset]
        clef_number = bytes[offset + 1]
        offset += 3
        pan = bytes[offset]
        volume = bytes[offset + 1]
        flags = bytes[offset + 2]
        offset += 3
        tuning_values = bytes[offset, string_count]
        raise Invalid, "Truncated TEF2 tuning" unless tuning_values&.length == string_count
        offset += 12
        # The name field keeps leftovers of an earlier name after its end.
        name = decode_text(bytes[offset, 16]).split("\0").first.to_s
        offset += 18
        track = {
          percussion: percussion_marker == 98,
          instrument: instrument,
          capo: capo,
          clef_type: clef_type,
          clef_number: clef_number,
          pan: pan,
          volume: volume,
          flags: flags,
          tuning: tuning_values.map { |value| 96 - value },
          name: name
        }
        # An earlier file's track can hold two instruments ("Banjo +
        # Guitar"): byte 4 is the first one's string count rather than 99,
        # and byte 10 the second one's sound.
        split = bytes[record + 4]
        if header[:early] && split.between?(1, string_count - 1)
          names = name.split("+", 2).map(&:strip)
          tracks << track.merge(tuning: track[:tuning].first(split), name: names.length == 2 ? names[0] : name)
          tracks << track.merge(tuning: track[:tuning].drop(split), instrument: bytes[record + 10], capo: 0, name: names.length == 2 ? names[1] : "")
        else
          tracks << track
        end
      end

      { repeats: repeats, texts: texts, lyrics_text: lyrics_text, percussions: [], chords: chords, rhythms: [], tracks: tracks }
    end

    # The header of an earlier file with no track records: the sounds at
    # 226 and 227, the string count at 230, where a second instrument's
    # strings start at 232 (99 when there is none), and the open strings
    # from 208 as pairs (the first instrument's, then the second's), each
    # stored as 84 - pitch.
    def self.early_header_tracks(bytes)
      strings = bytes[230]
      raise Invalid, "Invalid string count: #{strings}" unless (1..12).cover?(strings)

      split = bytes[232].between?(1, strings - 1) ? bytes[232] : strings
      track = { percussion: false, capo: 0, clef_type: 0, clef_number: 0, pan: 0, volume: 0, flags: 0, name: "" }
      tracks = [ track.merge(instrument: bytes[226], tuning: (0...split).map { |index| 84 - bytes[208 + 2 * index] }) ]
      tracks << track.merge(instrument: bytes[227], tuning: (0...(strings - split)).map { |index| 84 - bytes[209 + 2 * index] }) if split < strings
      tracks
    end

    def self.read_short(bytes, offset)
      (bytes[offset] & 0xFF) | ((bytes[offset + 1] & 0xFF) << 8)
    end

    def self.decode_text(values)
      raw = values.pack("C*")
      utf8 = raw.dup.force_encoding(Encoding::UTF_8)
      return utf8 if utf8.valid_encoding?

      raw.force_encoding(Encoding::Windows_1252).encode(Encoding::UTF_8)
    rescue EncodingError
      raw.force_encoding(Encoding::ISO_8859_1).encode(Encoding::UTF_8)
    end

    def self.header_measures(bytes)
      bytes[200] | (bytes[201] << 8)
    end

    def self.component_count(bytes)
      bytes[256] | (bytes[257] << 8)
    end
  end
end
