# frozen_string_literal: true

module Tef2
  # Parser for the TablEdit 3.00 TEF layout used by newer .tef files.
  #
  # TablEdit stores note positions in 64ths of a whole note.  The rest of
  # the native conversion pipeline uses 256 TEF ticks per quarter note, so
  # positions and durations are normalized while the file is read.
  class TableditV3Parser
    MAGIC = "debt".b.freeze
    MAGICS = [ MAGIC, "tbed".b ].freeze
    MAX_MEASURES = 512
    MAX_RECORDS = 100_000
    TEF2_TICKS_PER_QUARTER = 256
    TABLEDIT_UNITS_PER_WHOLE = 64

    class Invalid < StandardError; end

    def self.tabledit_v3?(bytes)
      bytes = bytes.bytes if bytes.is_a?(String)
      # TablEdit writes its marker as "debt" or, in some files, "tbed" (as
      # MuseScore's importer notes); the format word decides the version.
      bytes.length >= 0xCE && MAGICS.include?(bytes[0x38, 4].pack("C*")) && (read_u16(bytes, 0xCC) >> 8) == 10
    end

    def self.parse(bytes)
      bytes = bytes.bytes if bytes.is_a?(String)
      validate_file!(bytes)

      measures = parse_measures(bytes)
      instruments = parse_instruments(bytes)
      # TablEdit numbers the strings of all its instruments (modules) in one
      # sequence. One is the banjo part (FullParser.banjo_instrument); with
      # no five-string instrument (a tenor banjo or guitar tab) the first one
      # is the main part.
      # A drum kit is the main part only when there is nothing else.
      pitched = instruments.reject { |candidate| candidate[:percussion] }
      instrument = FullParser.banjo_instrument(pitched, strings: ->(candidate) { candidate[:strings] }, program: ->(candidate) { candidate[:midi_voice] }) ||
        pitched.find { |candidate| candidate[:strings].positive? } ||
        instruments.find { |candidate| candidate[:strings].positive? }
      raise Invalid, "TablEdit file has no fretted instrument" unless instrument

      first_string = instruments.take_while { |candidate| !candidate.equal?(instrument) }.sum { |candidate| candidate[:strings] }
      others = instruments.reject { |candidate| candidate.equal?(instrument) }
      notes, marker_count, chord_markers, text_markers, endings, tempo_changes, fingering_marks, score_marks, other_notes =
        parse_contents(bytes, measures, instruments.sum { |candidate| candidate[:strings] }, first_string: first_string, banjo_strings: instrument[:strings])
      raise Invalid, "TablEdit file contains no notes" if notes.empty?

      # The other instruments' notes, each on its own strings. A drum kit's
      # lines are drums: TablEdit plays a hit at the line's tuning plus its
      # fret, an octave down (as in TEF2), so its part is tuned an octave
      # down and plays on the drum channel.
      other_parts = others.map do |other|
        start = instruments.take_while { |candidate| !candidate.equal?(other) }.sum { |candidate| candidate[:strings] }
        part_notes = other_notes.select { |note| note[:string].between?(start, start + other[:strings] - 1) }
          .each_with_index.map { |note, index| note.merge(string: note[:string] - start, index: index) }
        tuning = other[:percussion] ? other[:tuning].map { |pitch| pitch - 12 } : other[:tuning]
        other.merge(tuning: tuning, notes: assign_chord_durations(link_ties(part_notes)), instrument_index: instruments.index { |candidate| candidate.equal?(other) })
      end

      text_values = parse_texts(bytes)
      texts = text_markers.filter_map do |marker|
        text = text_values[marker[:text_index]]
        next if text.to_s.empty?

        marker.merge(text: text, type: :text)
      end
      chord_definitions = parse_chords(bytes)
      chords = chord_markers.filter_map do |marker|
        definition = chord_definitions[marker[:chord_id]]
        next unless definition

        marker.merge(
          name: definition[:name],
          strings: definition[:strings].first(instrument[:strings]),
          first_fret: definition[:first_fret],
          type: :chord
        )
      end

      {
        measures: measures.length,
        measure_signatures: measures.map { |measure| measure.slice(:numerator, :denominator) },
        measure_keys: measures.map { |measure| measure[:key] },
        time_signature: measures.first.slice(:numerator, :denominator),
        tempo: read_u16(bytes, 6),
        strings: instrument[:strings],
        no_banjo: instrument[:strings] != 5,
        tracks: instruments.length,
        component_count: marker_count,
        tuning: instrument[:tuning],
        track_data: [ instrument ],
        other_instruments: others.map { |other| other[:name].to_s.strip.empty? ? "#{other[:strings]}-string instrument" : other[:name].strip },
        other_instrument_notes: other_notes.length,
        other_parts: other_parts,
        instrument_index: instruments.index { |candidate| candidate.equal?(instrument) },
        notes: assign_chord_durations(link_ties(notes)),
        chords: chords,
        tempo_changes: tempo_changes,
        time_sig_changes: [],
        endings: endings,
        repeats: [],
        reading_list: parse_reading_list(bytes),
        texts: texts,
        fingering_marks: fingering_marks,
        score_marks: score_marks,
        percussions: [],
        rhythms: [],
        annotations: {},
        title: indirect_text(bytes, 0x40),
        subtitle: indirect_text(bytes, 0x44),
        comment: indirect_text(bytes, 0x48),
        # Title Information's internet link and copyright (as MuseScore's
        # TablEdit importer reads them).
        internet_link: indirect_text(bytes, 0x84),
        copyright: indirect_text(bytes, 0x8C),
        lyrics_text: indirect_text(bytes, 0x4C),
        # TablEdit's lyrics aligned to notes (Score > Lyrics): verse numbers,
        # syllables and [C] chord names in one text. Empty in every private
        # file, so it is kept as written rather than parsed.
        aligned_lyrics: indirect_text(bytes, 0x50)
      }
    end

    def self.validate_file!(bytes)
      raise Invalid, "File too small for TablEdit 3.00 header" if bytes.length < 0xCE
      # The minimum header size above guarantees the signature and pointers.
      raise Invalid, "Invalid TablEdit file signature" unless MAGICS.include?(bytes[0x38, 4].pack("C*"))

      format = read_u16(bytes, 0xCC)
      raise Invalid, "Unsupported TablEdit format #{format >> 8}.00" unless (format >> 8) == 10
      raise Invalid, "Protected TablEdit files are unsupported" unless read_u32(bytes, 0x10).zero?
    end

    def self.parse_measures(bytes)
      pointer = read_u32(bytes, 0x5C)
      reader = Reader.new(bytes, pointer)
      reader.require!(8)
      structure_size = reader.u16
      count = reader.u16
      reader.skip(4)
      raise Invalid, "Invalid TablEdit measure count: #{count}" unless (1..MAX_MEASURES).cover?(count)
      raise Invalid, "Invalid TablEdit measure structure size: #{structure_size}" if structure_size < 8

      measures = count.times.map do
        reader.require!(8)
        flag = reader.u8
        reader.skip(1)
        key = reader.i8
        size = reader.u8
        denominator = reader.u8
        numerator = reader.u8
        reader.skip(2)
        raise Invalid, "Invalid TablEdit time signature" unless numerator.positive? && denominator.positive?

        units_numerator = numerator * TABLEDIT_UNITS_PER_WHOLE
        raise Invalid, "Unsupported non-integer TablEdit measure length" unless (units_numerator % denominator).zero?
        units = units_numerator / denominator

        {
          flag: flag,
          key: key,
          size: size,
          numerator: numerator,
          denominator: denominator,
          length_units: units
        }
      end

      measures
    rescue IndexError
      raise Invalid, "Truncated TablEdit measure section"
    end

    def self.parse_instruments(bytes)
      pointer = read_u32(bytes, 0x60)
      reader = Reader.new(bytes, pointer)
      reader.require!(4)
      structure_size = reader.u16
      count = reader.u16
      raise Invalid, "Invalid TablEdit instrument count" unless count.positive?
      raise Invalid, "Invalid TablEdit instrument structure size" if structure_size < 68

      count.times.map do
        reader.require!(68)
        strings = reader.u16
        first_string = reader.u16
        # The top bit of the fifth byte marks a drum kit.
        kind = reader.u8
        reader.skip(1)
        reader.skip(2)
        midi_voice = reader.u8
        midi_bank = reader.u8
        banjo5 = reader.u8
        reader.skip(1)
        capo = reader.u16
        middle_c = reader.u8
        clef = reader.u8
        output = reader.u16
        options = reader.u16
        raw_tuning = reader.bytes(12)
        name = decode_text(reader.bytes(36).take_while { |byte| byte != 0 })

        {
          strings: strings,
          first_string: first_string,
          percussion: kind.anybits?(0x80),
          midi_voice: midi_voice,
          midi_bank: midi_bank,
          banjo5: banjo5,
          capo: capo,
          middle_c: middle_c,
          clef: clef,
          output: output,
          options: options,
          tuning: raw_tuning.first(strings).map { |value| 96 - value },
          name: name
        }
      end
    rescue IndexError
      raise Invalid, "Truncated TablEdit instrument section"
    end

    def self.parse_contents(bytes, measures, string_count, first_string: 0, banjo_strings: string_count)
      pointer = read_u32(bytes, 0x3C)
      reader = Reader.new(bytes, pointer)
      reader.require!(4)
      offset = reader.u32
      notes = []
      marker_count = 0
      chord_markers = []
      text_markers = []
      endings = []
      tempo_changes = []
      fingering_marks = []
      score_marks = []
      other_notes = []
      measure_starts = [ 0 ]
      measures.each { |measure| measure_starts << measure_starts.last + measure[:length_units] }

      while offset != 0xFFFFFFFF
        marker_count += 1
        raise Invalid, "Too many TablEdit content records" if marker_count > MAX_RECORDS

        reader.require!(12)
        byte1 = reader.u8
        byte2 = reader.u8
        byte3 = reader.u8
        byte4 = reader.u8
        byte5 = reader.u8
        byte6 = reader.u8
        byte7 = reader.u8
        byte8 = reader.u8

        slot = offset >> 3
        absolute_units = slot / string_count
        # The string within the banjo; records on another instrument's
        # strings are notes (skipped) or marks anchored there (kept on the
        # banjo's first string).
        global_string = slot % string_count
        on_banjo = global_string.between?(first_string, first_string + banjo_strings - 1)
        string = on_banjo ? global_string - first_string : 0
        marker = byte1 & 0x3F

        if marker < 0x33
          measure, local_units = locate_measure(measure_starts, absolute_units)
          duration_code = byte2 & 0x1F
          effect1 = byte3 & 0x0F
          effect2 = byte5 & 0x0F
          effect3 = (byte5 >> 4) & 0x0F
          fingering_combo = byte7 & 0x1F
          note = {
            index: notes.length,
            component_index: marker_count - 1,
            absolute_position: absolute_units * TEF2_TICKS_PER_QUARTER / 16,
            measure: measure,
            position: local_units * TEF2_TICKS_PER_QUARTER / 16,
            string: string,
            fret: marker - 1,
            technique: effect1,
            effect1: effect1,
            effect2: effect2,
            effect3: effect3,
            modern_tabledit: true,
            pitch_shift: byte4 & 0x07,
            # Without a grace note, byte 4 holds the effect's setting as
            # adjusted with < and > in TablEdit (roll speed, vibrato,
            # tremolo, choke, staccato, brush and curvy-line positions).
            effect_setting: (byte1 & 0x40).zero? ? byte4 : 0,
            grace_note_effect: (byte4 >> 5) & 0x07,
            grace_note_fret: byte4 & 0x1F,
            tef2_duration: duration_ticks(duration_code),
            duration_code: duration_code,
            tuplet: tuplet_duration?(duration_code),
            # The three-bit value 7 marks a note tied from the previous
            # note on its string (as MuseScore's TablEdit importer reads
            # it); 0-6 are dynamics.
            dynamic: (byte2 >> 5) == 7 ? nil : byte2 >> 5,
            tied_from_previous: (byte2 >> 5) == 7,
            fingering_combo: fingering_combo,
            # Byte 7's top bits: 1 thumb stroke, 2 other-finger stroke, 3
            # upstroke, 4 downstroke (TablEdit's Hand palette, in that
            # order). 7 puts the left-hand fingering in the notation; the
            # right-hand part then holds its placement (0 default, 1 further
            # right, 2 below, 3 left, 4 above) instead of a finger.
            fingerings: modern_fingerings((byte7 >> 5) == 7 ? fingering_combo % 6 : fingering_combo),
            notation_fingering_placement: ((byte7 >> 5) == 7 ? fingering_combo / 6 : nil),
            stroke: byte7 >> 5,
            note_attributes: byte8,
            attributes: (byte3 >> 4) & 0x03,
            annotation: nil,
            # A tie to the next note, as Playtab exports before TablEdit's own
            # encoding was followed wrote it: byte 8 exactly 2. TablEdit
            # files use other byte 8 values (such as 0x22) that are not ties.
            tie: byte8 == 0x02,
            grace: (byte1 & 0x40) != 0,
            voice: (((byte3 >> 4) & 0x03) == 3 ? 2 : 1)
          }
          # Another instrument's note keeps its string in the shared
          # numbering; parse splits them by instrument.
          on_banjo ? notes << note : other_notes << note.merge(string: global_string)
        elsif byte1 == 0x3E
          # A fingering mark placed on a string with no note (TablEdit's
          # fingering palette inserts one when no note is selected). Byte 7
          # holds the fingering as on a note.
          measure, local_units = locate_measure(measure_starts, absolute_units)
          fingering_marks << { measure: measure, position: local_units * TEF2_TICKS_PER_QUARTER / 16, string: string, combo: byte7 & 0x1F }
        elsif marker == 0x39
          measure, local_units = locate_measure(measure_starts, absolute_units)
          text_markers << {
            measure: measure,
            position: local_units * TEF2_TICKS_PER_QUARTER / 16,
            string: string,
            text_index: byte2 | (byte3 << 8),
            # Byte 8 is 1 for a text anchored below the tablature, 0 above
            # (checked on 117 corpus texts against the printed PDFs).
            below: byte8 == 1
          }
        elsif byte1 == 0x35
          measure, local_units = locate_measure(measure_starts, absolute_units)
          chord_markers << {
            measure: measure,
            position: local_units * TEF2_TICKS_PER_QUARTER / 16,
            string: string,
            chord_id: byte2 | (byte3 << 8)
          }
        elsif marker == 0x33
          # Gaps are emitted as MusicXML rests by the builder.
          nil
        elsif byte1 == 0xB7
          measure, local_units = locate_measure(measure_starts, absolute_units)
          ending_flags = byte3
          endings << {
            measure: measure,
            position: local_units * TEF2_TICKS_PER_QUARTER / 16,
            ending_number: ending_flags & 0x07,
            ending_flags: (ending_flags >> 3) & 0x07,
            is_open: (ending_flags & 0x40) != 0,
            is_close: (ending_flags & 0x80) != 0,
            type: :ending
          }
        elsif byte1 == 0xFE
          measure, local_units = locate_measure(measure_starts, absolute_units)
          tempo_changes << {
            measure: measure,
            position: local_units * TEF2_TICKS_PER_QUARTER / 16,
            tempo: byte2 | (byte3 << 8),
            # The dialog's Duration: a gradual change over this many
            # quarter notes (0 for an immediate change).
            duration: byte4,
            type: :tempo_change
          }
        elsif SCORE_MARKS.include?(byte1 & 0x3F) || byte1 == 0xF5
          # Other palette marks, named from TablEdit's custom palette:
          # 0x36 musical sign (byte 2 is the sign: 0x6B fermata, 0x6C
          # inverted fermata), 0x37 accent, 0x38 crescendo marker (byte 7
          # the change), 0x3D legato controller or beam break (0xBD), and
          # 0x35 with both flags a special character (byte 2 the character).
          measure, local_units = locate_measure(measure_starts, absolute_units)
          score_marks << { measure: measure, position: local_units * TEF2_TICKS_PER_QUARTER / 16, string: string,
                           bytes: [ byte1, byte2, byte3, byte4, byte5, byte6, byte7, byte8 ] }
        else
          # A record kind Playtab does not know (TablEdit also has line
          # breaks, stem-length and spacing markers). Kept as written so TEF3
          # export returns it, and reported so the gap is visible.
          measure, local_units = locate_measure(measure_starts, absolute_units)
          score_marks << { measure: measure, position: local_units * TEF2_TICKS_PER_QUARTER / 16, string: string,
                           bytes: [ byte1, byte2, byte3, byte4, byte5, byte6, byte7, byte8 ], unknown: true }
        end

        offset = reader.u32
      end

      [ notes, marker_count, chord_markers, text_markers, endings, tempo_changes, fingering_marks, score_marks, other_notes ]
    rescue IndexError
      raise Invalid, "Truncated TablEdit content section"
    end

    def self.locate_measure(starts, absolute_units)
      index = starts.each_cons(2).with_index.find { |(_start, finish), _index| absolute_units < finish }&.last
      raise Invalid, "TablEdit note lies outside its measure map" unless index

      [ index, absolute_units - starts[index] ]
    end

    # TablEdit's right-hand letters, in its TIMRP order.
    RIGHT_HAND = [ nil, "T", "I", "M", "R", "P" ].freeze
    SCORE_MARKS = [ 0x36, 0x37, 0x38, 0x3D ].freeze

    # Byte 7's low five bits combine both hands as right hand * 6 + left
    # hand, as MuseScore's TablEdit importer reads them. Left hand 1-5 are
    # TablEdit's fingers 0-4, thumb to little finger, shown circled (the
    # thumb as a circled T when the preference replaces 0). Right hand 1-5
    # are T, I, M, R, P, shown without a circle, so 6 alone is the plain
    # right-hand thumb.
    def self.modern_fingerings(combo)
      left = combo % 6
      [ (left - 1 if left >= 1), RIGHT_HAND[combo / 6] ].compact
    end

    # Moves each "tied from the previous note" flag to that previous note
    # on the same string, where the MusicXML builder starts the tie.
    def self.link_ties(notes)
      notes.group_by { |note| note[:string] }.each_value do |string_notes|
        string_notes.sort_by { |note| note[:absolute_position] }.each_cons(2) do |previous, note|
          previous[:tie] = true if note[:tied_from_previous]
        end
      end
      notes
    end

    def self.assign_chord_durations(notes)
      notes.group_by { |note| [ note[:measure], note[:position] ] }.each_value do |group|
        next if group.length <= 1

        duration = group.map { |note| note[:tef2_duration] }.max
        primary = group.find { |note| note[:tef2_duration] == duration } || group.first
        group.each do |note|
          is_primary = note.equal?(primary)
          # MusicXML gives a chord one length; keep each note's own for export.
          note[:own_duration] = note[:tef2_duration] if note[:tef2_duration] != duration
          note[:tef2_duration] = duration
          note[:is_chord] = !is_primary
        end
      end
      notes.each { |note| note[:is_chord] = false unless note.key?(:is_chord) }
    end

    # Code 31 (-1 in five bits) is the dotted whole note, one step longer
    # than the whole note (0) in TablEdit's longest-first duration order.
    def self.duration_ticks(code)
      length_units = {
        0 => 64, 1 => 48, 2 => 32, 3 => 32, 4 => 24, 5 => 16,
        6 => 16, 7 => 12, 8 => 8, 9 => 8, 10 => 6, 11 => 4,
        12 => 4, 13 => 3, 14 => 2, 15 => 2, 16 => 1.5, 17 => 1, 18 => 1,
        19 => 56, 22 => 28, 25 => 14, 28 => 7, 31 => 96
      }[code]
      raise Invalid, "Unsupported TablEdit duration code #{code}" unless length_units

      # Codes run longest first in threes (dotted, triplet, plain), so 16 is
      # the dotted 64th, one and a half units.
      (length_units * TEF2_TICKS_PER_QUARTER / 16).to_i
    end

    def self.tuplet_duration?(code)
      [ 2, 5, 8, 11, 14, 17 ].include?(code)
    end

    def self.parse_texts(bytes)
      pointer = read_u32(bytes, 0x54)
      return [] if pointer.zero?

      reader = Reader.new(bytes, pointer)
      count = reader.u16
      count.times.map { reader.text }
    rescue IndexError
      raise Invalid, "Truncated TablEdit text section"
    end

    # The reading list (header pointer 0x80): a u16 record size and count,
    # then one record per measure range, starting with the 1-based first
    # and last measure. The rest of a record is the range's name, which
    # files written by TablEdit leave as uninitialized memory.
    def self.parse_reading_list(bytes)
      return [] if bytes.length < 0x84

      pointer = read_u32(bytes, 0x80)
      return [] if pointer.zero?

      reader = Reader.new(bytes, pointer)
      reader.require!(4)
      size = reader.u16
      count = reader.u16
      raise Invalid, "Invalid TablEdit reading list" if size < 4 || count > ReadingList::MAX_SEQUENCES

      count.times.map do |index|
        record = Reader.new(bytes, pointer + 4 + index * size)
        record.require!(size)
        [ record.u16, record.u16 ]
      end
    rescue IndexError
      raise Invalid, "Truncated TablEdit reading list"
    end

    def self.parse_chords(bytes)
      pointer = read_u32(bytes, 0x58)
      return [] if pointer.zero?

      reader = Reader.new(bytes, pointer)
      structure_size = reader.u16
      count = reader.u16
      raise Invalid, "Invalid TablEdit chord structure size" if structure_size < 32

      count.times.map do
        record = reader.bytes(structure_size)
        frets = record.first(7).map do |value|
          symbol = value >> 5
          low_fret = value & 0x1F
          symbol == 7 || low_fret == 0x1F ? -1 : low_fret
        end
        name = decode_text(record[14, 17].take_while { |value| value != 0 }).strip
        first_fret = record[31].to_i
        { name: name, strings: frets, first_fret: first_fret.positive? ? first_fret : 1 }
      end
    rescue IndexError
      raise Invalid, "Truncated TablEdit chord section"
    end

    def self.indirect_text(bytes, field_offset)
      pointer = read_u32(bytes, field_offset)
      return "" if pointer.zero?

      Reader.new(bytes, pointer).text
    rescue IndexError
      raise Invalid, "Truncated TablEdit text field"
    end

    def self.read_u16(bytes, offset)
      bytes.fetch(offset) | (bytes.fetch(offset + 1) << 8)
    rescue IndexError
      raise Invalid, "Truncated TablEdit header"
    end

    def self.decode_text(values)
      raw = values.pack("C*")
      utf8 = raw.dup.force_encoding(Encoding::UTF_8)
      return utf8 if utf8.valid_encoding?

      raw.force_encoding(Encoding::Windows_1252).encode(Encoding::UTF_8)
    rescue EncodingError
      raw.force_encoding(Encoding::ISO_8859_1).encode(Encoding::UTF_8)
    end

    def self.read_u32(bytes, offset)
      bytes.fetch(offset) |
        (bytes.fetch(offset + 1) << 8) |
        (bytes.fetch(offset + 2) << 16) |
        (bytes.fetch(offset + 3) << 24)
    rescue IndexError
      raise Invalid, "Truncated TablEdit pointer table"
    end

    class Reader
      def initialize(bytes, position)
        @bytes = bytes
        @position = position
      end

      def require!(length)
        raise IndexError if @position.negative? || @position + length > @bytes.length
      end

      def skip(length)
        require!(length)
        @position += length
      end

      def u8
        require!(1)
        value = @bytes[@position]
        @position += 1
        value
      end

      def i8
        value = u8
        value >= 128 ? value - 256 : value
      end

      def u16
        u8 | (u8 << 8)
      end

      def u32
        u8 | (u8 << 8) | (u8 << 16) | (u8 << 24)
      end

      def bytes(length)
        require!(length)
        value = @bytes[@position, length]
        @position += length
        value
      end

      def text
        size = u16
        raise IndexError if size.zero?

        value = TableditV3Parser.decode_text(bytes(size - 1))
        u8
        value
      end
    end
  end
end
