# frozen_string_literal: true

require "nokogiri"

module Tef2
  # Builds partwise MusicXML from FullParser output
  # Matches alphaTab's expectations: two staves (tab + notation), identical content
  class FullMusicxmlBuilder
    TICKS_PER_QUARTER = 960
    DIVISIONS = 960
    TEF2_TICKS_PER_QUARTER = 256
    TEF2_TICKS_PER_BEAT = 256

    # Open G tuning: MIDI pitches for strings 1-5 (high to low)
    DEFAULT_TUNING = [ 62, 59, 55, 50, 67 ].freeze

    # Characters outside the XML 1.0 Char production.
    XML_INVALID_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/

    # Verified TEF2 fingering annotation codes -> displayed finger number
    # (2-5 = fingers 1-4; 18 = middle finger, verified against TefView "M").
    # Code 6 is the thumb and renders as the "TEF fingering T" label.
    FINGERING_ANNOTATIONS = { 2 => "1", 3 => "2", 4 => "3", 5 => "4", 18 => "2" }.freeze

    # A fingering code with its high bits set, printed above the tablature
    # (New Slang 2: 164 = 128 + 32 + 4 prints a circled 3 above the tab).
    def self.placed_fingering(annotation)
      FINGERING_ANNOTATIONS[annotation & 0x1F] if annotation >= 0x80
    end

    # Annotation codes verified in TefView to have no useful visible meaning,
    # omitted from the rendered score: 1 = enlarged fret number (display
    # emphasis), 96 = stray unfilled down-triangle (likely accidental),
    # 198 = no visible rendering at all.
    SUPPRESSED_ANNOTATIONS = [ 1, 96, 198 ].freeze

    # Build MusicXML from FullParser output
    # @param parsed [Hash] output from FullParser.parse
    # @return [String] MusicXML document
    def self.build(parsed)
      measures = parsed[:measures]
      notes = parsed[:notes]
      annotations = parsed[:annotations]
      texts = parsed[:texts] || []
      chords = parsed[:chords] || []
      endings = parsed[:endings] || []
      tempo_changes = parsed[:tempo_changes] || []
      time_sig = parsed[:time_signature]
      tempo = parsed[:tempo]
      strings = parsed[:strings]
      tuning = parsed[:tuning] || DEFAULT_TUNING
      measure_signatures = parsed[:measure_signatures]
      capo = (parsed[:track_data] || []).map { |track| track[:capo].to_i }.max.to_i
      # TablEdit stores the tuning as it sounds with the capo on (open G
      # under capo 2 is aEAC#E). Playtab keeps the open strings and the capo,
      # as its capo setting does: the tab and notation read as the capo'd
      # shapes, and the capo is added on playback. Against the other parts
      # of the Banjo Hangout capo files, the stored tuning is the sounding
      # one in 601 of 624 parts.
      tuning = open_tuning(tuning, capo)
      # TablEdit writes 5th-string frets from that string's own nut and keeps
      # its capo (as "capo - 5", in the low nibble of the banjo5 byte; equal
      # to the main capo when the two are aligned). Playtab writes them from
      # the 5th-string capo, so they are shifted by it (see display_fret).
      banjo5 = ((parsed[:track_data] || []).first || {})[:banjo5]
      # A file with no five-string banjo has another instrument as its main
      # part, without a banjo's 5th string.
      banjo_part = !parsed[:no_banjo]
      fifth_offset = banjo_part ? (banjo5.nil? ? capo : banjo5.to_i & 0x0F) : nil
      lyrics_text = parsed[:lyrics_text].to_s
      instrument = ((parsed[:track_data] || []).first || {}).merge(aligned_lyrics: parsed[:aligned_lyrics].to_s.delete("\0"))
      instrument = instrument.except(:banjo5) unless banjo_part
      # Beside other parts the banjo part keeps its name from the file, which
      # may name what it plays ("Vocals"); alone it is simply the banjo.
      file_name = instrument[:name].to_s.strip.presence
      main_name = if banjo_part
        (parsed[:other_parts] || []).any? && file_name || "Banjo"
      else
        file_name || "#{strings}-string instrument"
      end
      guides = parsed[:reading_guides]
      fingering_marks = parsed[:fingering_marks] || []
      score_marks = parsed[:score_marks] || []
      tef2_marks = parsed[:tef2_marks] || []
      # TablEdit 3 keeps a key per measure; TEF2 imports keep G major.
      keys = parsed[:measure_keys] || Array.new(measures, 1)
      other_parts = parsed[:other_parts] || []

      builder = Nokogiri::XML::Builder.new(encoding: "UTF-8") do |xml|
        xml.send("score-partwise", version: "3.1") do
          write_identification(xml, lyrics_text, instrument, parsed)

          xml.send("part-list") do
            xml.send("score-part", id: "P1") do
              xml.send("part-name", main_name)
              xml.send("score-instrument", id: "P1-I1") do
                xml.send("instrument-name", main_name)
              end
              xml.send("midi-instrument", id: "P1-I1") do
                xml.send("midi-channel", 1)
                # MusicXML program and bank numbers are one-based; TablEdit's
                # are zero-based (105 is the General MIDI banjo).
                xml.send("midi-program", (instrument[:midi_voice] || instrument[:instrument] || (banjo_part ? 105 : 25)).to_i.clamp(0, 127) + 1)
                xml.send("midi-bank", instrument[:midi_bank].to_i + 1)
              end
            end
            other_parts.each_with_index { |other, index| write_other_score_part(xml, "P#{index + 2}", other, index) }
          end

          xml.part(id: "P1") do
            pairs = note_pairs(notes)
            measures.times do |m|
              xml.measure(number: m + 1) do
                measure_time_sig = measure_signatures&.fetch(m, time_sig) || time_sig
                write_measure_attributes(xml, m, measure_time_sig, tempo, strings, tuning, key: keys[0].to_i, capo: capo) if m == 0
                if m.positive?
                  key_change = keys[m] != keys[m - 1] ? keys[m].to_i : nil
                  time_change = measure_signatures && measure_time_sig != measure_signatures[m - 1] ? measure_time_sig : nil
                  write_measure_changes(xml, key_change, time_change) if key_change || time_change
                end
                write_tempo_direction(xml, tempo) if m == 0 && tempo > 0
                guides ? write_reading_guides(xml, guides, m, location: "left") : write_measure_barlines(xml, m, endings, location: "left")
                write_fingering_marks(xml, fingering_marks.select { |mark| mark[:measure] == m })
                write_score_marks(xml, score_marks.select { |mark| mark[:measure] == m })
                write_tef2_marks(xml, tef2_marks.select { |mark| mark[:measure] == m })
                # Tempo changes sit at the start of the measure with an absolute
                # offset; written in the note stream as well, alphaTab would
                # count their position twice.
                tempo_changes.select { |change| change[:measure] == m }.each do |change|
                  write_tempo_direction(xml, change[:tempo], position: change[:position], duration: change[:duration])
                end
                write_measure_notes(xml, m, notes, annotations, texts, chords, strings, tuning, measure_time_sig, capo: fifth_offset, pairs: pairs)
                guides ? write_reading_guides(xml, guides, m, location: "right") : write_measure_barlines(xml, m, endings, location: "right")
              end
            end
          end

          # The file's other instruments, one part each, after the banjo:
          # their own strings and tuning, the banjo's measures, time and key
          # changes and barlines, their own texts and chords, and no tempo marks.
          other_parts.each_with_index do |other, index|
            xml.part(id: "P#{index + 2}") do
              other_pairs = note_pairs(other[:notes])
              # A drum kit has no capo: its lines are drum sounds.
              other_capo = other[:percussion] ? 0 : other[:capo].to_i
              other_tuning = open_tuning(other[:tuning], other_capo)
              measures.times do |m|
                xml.measure(number: m + 1) do
                  measure_time_sig = measure_signatures&.fetch(m, time_sig) || time_sig
                  write_measure_attributes(xml, m, measure_time_sig, tempo, other[:strings], other_tuning, key: keys[0].to_i, capo: other_capo) if m == 0
                  if m.positive?
                    key_change = keys[m] != keys[m - 1] ? keys[m].to_i : nil
                    time_change = measure_signatures && measure_time_sig != measure_signatures[m - 1] ? measure_time_sig : nil
                    write_measure_changes(xml, key_change, time_change) if key_change || time_change
                  end
                  guides ? write_reading_guides(xml, guides, m, location: "left") : write_measure_barlines(xml, m, endings, location: "left")
                  if [ other[:notes], other[:texts].to_a, other[:chords].to_a ].any? { |items| items.any? { |item| item[:measure] == m } }
                    write_measure_notes(xml, m, other[:notes], annotations, other[:texts].to_a, other[:chords].to_a, other[:strings], other_tuning, measure_time_sig, capo: other_fifth_offset(other), pairs: other_pairs)
                  else
                    write_empty_measure(xml, measure_time_sig)
                  end
                  guides ? write_reading_guides(xml, guides, m, location: "right") : write_measure_barlines(xml, m, endings, location: "right")
                end
              end
            end
          end
        end
      end
      # Unindented: indentation is about 40% of a large score, and the
      # MusicXML limit is 8 MB. TablEdit texts can hold control characters
      # (symbol-font glyphs in a text marker); XML 1.0 cannot carry them even
      # as character references, and Nokogiri writes them as they are, so
      # they are dropped here rather than leaving a document no strict
      # parser opens.
      builder.to_xml(save_with: Nokogiri::XML::Node::SaveOptions::AS_XML).gsub(XML_INVALID_CHARACTERS, "")
    end

    private

    # A part for one of the file's other instruments (guitar, bass, …).
    # MIDI channel 10 is General MIDI's drums: percussion plays there, and
    # other parts skip it.
    def self.write_other_score_part(xml, id, other, index)
      fallback = other[:percussion] ? "Percussion" : "#{other[:strings]}-string instrument"
      name = other[:name].to_s.strip.empty? ? fallback : other[:name].strip
      program = other[:midi_voice] || other[:instrument]
      xml.send("score-part", id: id) do
        xml.send("part-name", name)
        xml.send("score-instrument", id: "#{id}-I1") { xml.send("instrument-name", name) }
        xml.send("midi-instrument", id: "#{id}-I1") do
          channel = index + 2
          xml.send("midi-channel", other[:percussion] ? 10 : channel >= 10 ? channel + 1 : channel)
          xml.send("midi-program", program.to_i.clamp(0, 127) + 1)
          xml.send("midi-bank", other[:midi_bank].to_i + 1)
        end
      end
    end

    # The open strings under a capo, from TablEdit's sounding tuning.
    def self.open_tuning(tuning, capo)
      tuning.map { |pitch| pitch - capo }
    end

    # Another five-string part (a second banjo) is written as the banjo is:
    # 5th-string frets from its 5th-string capo, at the neck without one.
    # Other instruments have no banjo 5th string (nil).
    def self.other_fifth_offset(other)
      # A five-line drum kit has no banjo 5th string.
      return if other[:strings] != 5 || other[:percussion]

      other[:banjo5].nil? ? other[:capo].to_i : other[:banjo5].to_i & 0x0F
    end

    # A measure where an instrument has no notes: a rest on both staves.
    def self.write_empty_measure(xml, time_sig)
      duration = tef2_to_xml_duration(tef2_ticks_per_measure(time_sig))
      write_rest(xml, duration, staff: 1)
      xml.backup { xml.duration duration }
      write_rest(xml, duration, staff: 2)
    end

    def self.write_measure_attributes(xml, measure_index, time_sig, tempo, strings, tuning, key: 1, capo: 0)
      xml.attributes do
        xml.divisions DIVISIONS
        xml.key { xml.fifths key }
        write_time_signature(xml, time_sig)
        xml.staves 2

        # Staff 1: Standard notation
        xml.clef(number: "1") { xml.sign "G"; xml.line 2; xml.send("clef-octave-change", -1) }
        # Staff 2: Tablature
        xml.clef(number: "2") { xml.sign "TAB"; xml.line 5 }
        xml.send("staff-details", number: "2", "print-object" => "yes") do
          xml.send("staff-type", "alternate")
          xml.send("staff-lines", strings)
          # MusicXML staff-tuning goes from low to high (string 5 to string 1).
          tuning.reverse.each_with_index do |pitch, index|
            xml.send("staff-tuning", line: index + 1) do
              xml.send("tuning-step", pitch_step(pitch))
              xml.send("tuning-alter", pitch_alter(pitch))
              xml.send("tuning-octave", pitch_octave(pitch))
            end
          end
          # Frets are relative to the capo (the 5th string's too, see
          # display_fret), and alphaTab plays the capo from here.
          xml.capo capo if capo.positive?
        end
      end
    end

    # Fingering marks on strings with no note. MusicXML has nowhere to draw
    # them, so they are kept (at the start of the measure, with an absolute
    # offset like Playtab's other anchored directions) for TEF3 export.
    def self.write_fingering_marks(xml, marks)
      marks.each do |mark|
        xml.direction("data-playtab-string" => mark[:string]) do
          xml.send("direction-type") { xml.send("other-direction", "TEF fingering mark #{mark[:combo]}") }
          xml.offset tef2_to_xml_duration(mark[:position]) if mark[:position].to_i.positive?
          xml.staff 2
        end
      end
    end

    # Marks from TablEdit's palettes that Playtab does not draw yet (musical
    # signs such as fermatas, accents, crescendo markers, legato controllers,
    # beam breaks, special characters), kept byte for byte for TEF3 export.
    # TEF2's repeat signs, fingering marks on strings with no note and
    # other marks, kept byte for byte (with the string across every part)
    # for TEF2 export; the repeats themselves are drawn from the playing
    # order.
    def self.write_tef2_marks(xml, marks)
      marks.each do |mark|
        xml.direction("data-playtab-string" => mark[:string]) do
          xml.send("direction-type") { xml.send("other-direction", "TEF2 mark #{mark[:bytes].map { |byte| format('%02X', byte) }.join(' ')}") }
          xml.offset tef2_to_xml_duration(mark[:position]) if mark[:position].to_i.positive?
          xml.staff 2
        end
      end
    end

    def self.write_score_marks(xml, marks)
      marks.each do |mark|
        xml.direction("data-playtab-string" => mark[:string]) do
          xml.send("direction-type") { xml.send("other-direction", "TEF mark #{mark[:bytes].map { |byte| format('%02X', byte) }.join(' ')}") }
          xml.offset tef2_to_xml_duration(mark[:position]) if mark[:position].to_i.positive?
          xml.staff 2
        end
      end
    end

    def self.write_measure_changes(xml, key, time_sig)
      xml.attributes do
        xml.key { xml.fifths key } if key
        write_time_signature(xml, time_sig) if time_sig
      end
    end

    # Repeat signs, endings and jumps decoded from a TablEdit reading list
    # (ReadingList.decode). Endings use the shape the editor authors: each
    # numbered ending starts on its first measure's left barline and stops
    # on its last measure's right barline.
    def self.write_reading_guides(xml, bars, measure_index, location:)
      bar = bars[measure_index]
      previous = measure_index.positive? ? bars[measure_index - 1] : nil
      following = bars[measure_index + 1]
      if location == "left"
        ending_start = bar[:endings].any? && previous&.dig(:endings) != bar[:endings]
        if bar[:forward] || ending_start
          xml.barline(location: "left") do
            xml.ending(number: bar[:endings].join(","), type: "start") if ending_start
            xml.repeat(direction: "forward") if bar[:forward]
          end
        end
        write_jump_direction(xml, "segno") { xml.segno } if bar[:segno]
        write_jump_direction(xml, "coda") { xml.coda } if bar[:coda]
        return
      end

      # Jumps are measure-level sounds; alphaTab draws their D.C., D.S.,
      # To Coda and Fine text itself (Playtab reads a D.C./D.S. as al Coda
      # or al Fine when the score has a To Coda or Fine).
      xml.sound(tocoda: "coda") if bar[:to_coda]
      xml.sound(fine: "yes") if bar[:fine]
      xml.sound(dacapo: "yes") if bar[:dacapo]
      xml.sound(dalsegno: "segno") if bar[:dalsegno]
      ending_stop = bar[:endings].any? && following&.dig(:endings) != bar[:endings]
      return unless bar[:backward].positive? || ending_stop

      xml.barline(location: "right") do
        xml.send("bar-style", "light-heavy") if bar[:backward].positive?
        xml.ending(number: bar[:endings].join(","), type: "stop") if ending_stop
        xml.repeat(direction: "backward", times: bar[:backward]) if bar[:backward].positive?
      end
    end

    # A segno or coda sign; its <sound> attribute names the jump target.
    def self.write_jump_direction(xml, attribute)
      xml.direction(placement: "above") do
        xml.send("direction-type") { yield }
        xml.sound(attribute => attribute)
      end
    end

    def self.write_measure_barlines(xml, measure_index, endings, location:)
      measure_endings = endings.select { |ending| ending[:measure] == measure_index }
      return if measure_endings.empty?

      # One-measure volta spans synthesized from the TEF2 repeat table
      # (RepeatMap) and explicit single-measure endings: start at the left
      # barline, stop at the right barline.
      span_endings = measure_endings.select do |ending|
        ending[:span] && !ending[:is_close] && ending[:ending_number].to_i.positive?
      end

      if location == "left"
        forward = measure_endings.any? { |ending| ending[:is_open] }
        return if forward == false && span_endings.empty?

        xml.barline(location: "left") do
          xml.repeat(direction: "forward") if forward
          span_endings.each { |ending| xml.ending(number: ending[:ending_number].to_s, type: "start") }
        end
        return
      end

      closing = measure_endings.find { |ending| ending[:is_close] }
      if closing
        number = closing[:ending_number].to_i
        xml.barline(location: "right") do
          if number >= 2
            xml.ending(number: number - 1, type: "stop")
            xml.repeat(direction: "backward", times: number - 1)
          else
            xml.repeat(direction: "backward")
          end
        end
      end

      measure_endings.select { |ending| !ending[:is_close] && !ending[:span] && ending[:ending_number].to_i.positive? }.each do |ending|
        xml.barline(location: "right") do
          xml.ending(number: ending[:ending_number], type: "start")
        end
      end

      span_endings.each do |ending|
        xml.barline(location: "right") do
          xml.ending(number: ending[:ending_number].to_s, type: "stop")
          xml.repeat(direction: "backward") if ending[:repeat]
        end
      end
    end

    def self.write_time_signature(xml, time_sig)
      xml.time { xml.beats time_sig[:numerator]; xml.send("beat-type", time_sig[:denominator]) }
    end

    def self.write_tempo_direction(xml, tempo, position: 0, duration: 0)
      attributes = { placement: "above" }
      attributes["data-playtab-tempo-duration"] = duration if duration.to_i.positive?
      xml.direction(attributes) do
        xml.send("direction-type") do
          xml.metronome do
            xml.send("beat-unit", "quarter")
            xml.send("per-minute", tempo)
          end
        end
        xml.offset tef2_to_xml_duration(position) if position.to_i.positive?
      end
    end

    # Hammer-ons, pull-offs, slides and ties pair a note with one up to a few
    # bars on, so they come from all of a part's notes, not one measure's. They
    # do not depend on the measure being written, so a part builds them once
    # (a long part rebuilt them for every measure, which made big files slow).
    def self.note_pairs(notes)
      by_string = notes.group_by { |n| n[:string] }
      { technique: build_technique_pairs(by_string), slide: build_slide_pairs(by_string), tie: build_tie_pairs(by_string) }
    end

    def self.write_measure_notes(xml, measure_index, notes, annotations, texts, chords, strings, tuning, time_sig, capo: 0, pairs: nil)
      # Filter notes for this measure
      measure_notes = notes.select { |n| n[:measure] == measure_index }
      measure_texts = texts.select { |text| text[:measure] == measure_index }
      measure_chords = chords.select { |chord| chord[:measure] == measure_index }
      return if measure_notes.empty? && measure_texts.empty? && measure_chords.empty?

      # Technique pairs come from ALL notes (techniques can span measures).
      technique_pairs, slide_pairs, tie_pairs = (pairs || note_pairs(notes)).values_at(:technique, :slide, :tie)

      # Sort notes by position. A note held past the next note's start is
      # written up to that start: MusicXML cannot overlap notes in one voice
      # (alphaTab then shifts the rest of the staff). Its TablEdit length is
      # kept as "TEF held" metadata for TEF3 export.
      onsets = measure_notes.map { |n| n[:position] }.uniq.sort
      # A chord's main note comes first; members written before it would
      # attach to the previous beat. (sort_by is not stable, so the order is
      # spelled out.)
      sorted_notes = measure_notes.each_with_index.sort_by { |n, index| [ n[:position], n[:is_chord] ? 1 : 0, index ] }.map(&:first).map do |note|
        following = onsets.find { |onset| onset > note[:position] }
        next note unless following && note[:position] + note[:tef2_duration].to_i > following

        note.merge(tef2_duration: following - note[:position], held_ticks: note[:tef2_duration])
      end
      # alphaTab puts a chord's notes in its first note's voice, whatever
      # their own; grace notes are written there too.
      head = nil
      sorted_notes.each do |note|
        head = note unless note[:is_chord] && head
        note[:chord_voice] = voice_of(head)
      end

      # Track cursor for rest insertion (in TEF2 ticks)
      ticks_per_measure = tef2_ticks_per_measure(time_sig)
      cursor = 0
      metadata_positions = (measure_texts + measure_chords).map { |item| item[:position].to_i }.uniq.sort
      metadata_index = 0

      # === STAFF 1: Standard notation ===
      # The divisions staff 1 actually wrote: durations are rounded note by
      # note, so staff 2 must back up by their sum, not the measure length.
      written = 0
      sorted_notes.each_with_index do |note, note_index|
        tef2_pos = note[:position]
        tef2_dur = note[:tef2_duration]

        while metadata_index < metadata_positions.length && metadata_positions[metadata_index] <= tef2_pos
          write_measure_metadata(
            xml,
            measure_texts.select { |text| text[:position].to_i == metadata_positions[metadata_index] },
            measure_chords.select { |chord| chord[:position].to_i == metadata_positions[metadata_index] },
            staff: 1, position: metadata_positions[metadata_index]
          )
          metadata_index += 1
        end

        # Insert rest if gap
        if tef2_pos > cursor
          rest_dur_tef2 = tef2_pos - cursor
          rest_dur_xml = tef2_to_xml_duration(rest_dur_tef2)
          write_rest(xml, rest_dur_xml, staff: 1)
          written += rest_dur_xml
        elsif tef2_pos < cursor && !note[:is_chord]
          xml.backup { xml.duration tef2_to_xml_duration(cursor - tef2_pos) }
          written -= tef2_to_xml_duration(cursor - tef2_pos)
        end
        write_chord_graces(xml, sorted_notes, note_index, tuning, staff: 1, capo: capo)

        write_note_notation(xml, note, technique_pairs, slide_pairs, tie_pairs, tuning, capo: capo)
        written += tef2_to_xml_duration(tef2_dur) unless note[:is_chord]
        # Time moves on by a chord's first note alone, as MusicXML reads it;
        # a member's own length (an annotation's longer hold) does not.
        cursor = tef2_pos + tef2_dur unless note[:is_chord] && tef2_pos < cursor
      end

      while metadata_index < metadata_positions.length
        write_measure_metadata(
          xml,
          measure_texts.select { |text| text[:position].to_i == metadata_positions[metadata_index] },
          measure_chords.select { |chord| chord[:position].to_i == metadata_positions[metadata_index] },
          staff: 1, position: metadata_positions[metadata_index]
        )
        metadata_index += 1
      end

      # End-of-measure rest for staff 1
      if cursor < ticks_per_measure
        rest_dur_tef2 = ticks_per_measure - cursor
        rest_dur_xml = tef2_to_xml_duration(rest_dur_tef2)
        write_rest(xml, rest_dur_xml, staff: 1)
        written += rest_dur_xml
      end

      # === STAFF 2: Tablature (use backup to go back to measure start) ===
      # Back up exactly as far as staff 1 went: a last note held past the
      # barline, or rounded durations, would otherwise start the tablature
      # early or late.
      xml.backup { xml.duration written }
      cursor = 0
      metadata_index = 0

      sorted_notes.each_with_index do |note, note_index|
        tef2_pos = note[:position]
        tef2_dur = note[:tef2_duration]

        while metadata_index < metadata_positions.length && metadata_positions[metadata_index] <= tef2_pos
          write_measure_metadata(
            xml,
            measure_texts.select { |text| text[:position].to_i == metadata_positions[metadata_index] },
            measure_chords.select { |chord| chord[:position].to_i == metadata_positions[metadata_index] },
            staff: 2, position: metadata_positions[metadata_index]
          )
          metadata_index += 1
        end

        # Insert rest if gap
        if tef2_pos > cursor
          rest_dur_tef2 = tef2_pos - cursor
          rest_dur_xml = tef2_to_xml_duration(rest_dur_tef2)
          write_rest(xml, rest_dur_xml, staff: 2)
        elsif tef2_pos < cursor && !note[:is_chord]
          xml.backup { xml.duration tef2_to_xml_duration(cursor - tef2_pos) }
        end
        write_chord_graces(xml, sorted_notes, note_index, tuning, staff: 2, capo: capo)

        write_note_tab(xml, note, technique_pairs, slide_pairs, tie_pairs, annotations, strings, tuning, capo: capo)
        cursor = tef2_pos + tef2_dur unless note[:is_chord] && tef2_pos < cursor
      end

      while metadata_index < metadata_positions.length
        write_measure_metadata(
          xml,
          measure_texts.select { |text| text[:position].to_i == metadata_positions[metadata_index] },
          measure_chords.select { |chord| chord[:position].to_i == metadata_positions[metadata_index] },
          staff: 2, position: metadata_positions[metadata_index]
        )
        metadata_index += 1
      end

      # End-of-measure rest for staff 2
      if cursor < ticks_per_measure
        rest_dur_tef2 = ticks_per_measure - cursor
        rest_dur_xml = tef2_to_xml_duration(rest_dur_tef2)
        write_rest(xml, rest_dur_xml, staff: 2)
      end
    end

    def self.write_measure_metadata(xml, texts, chords, staff:, position: 0)
      # Texts printed above the tablature (chord names, section marks) and
      # below it (lyrics) on one beat are two directions.
      texts.partition { |text| text[:below] }.reverse.each do |group|
        text_values = group.map { |text| text[:text].to_s.strip }.reject(&:empty?)
        next if text_values.empty?

        direction_attributes = { placement: group.first[:below] ? "below" : "above" }
        if group.length == 1 && group.first[:string].to_i.between?(0, 4)
          direction_attributes["data-playtab-string"] = group.first[:string].to_i
        end
        xml.direction(direction_attributes) do
          xml.send("direction-type") { xml.words(text_values.join(" / ")) }
          xml.offset tef2_to_xml_duration(position) if position.to_i.positive?
          xml.staff staff
        end
      end

      chords.each { |chord| write_harmony(xml, chord, staff:, position:) }
    end

    def self.write_harmony(xml, chord, staff:, position: 0)
      name = chord[:name].to_s.strip
      return if name.empty?

      match = name.match(/\A([A-Ga-g])([#b♯♭]?)(.*)\z/)
      root = match ? match[1].upcase : "C"
      accidental = match ? match[2] : ""
      suffix = match ? match[3] : name
      alter = { "#" => 1, "♯" => 1, "b" => -1, "♭" => -1 }[accidental]

      harmony_attributes = { placement: "above" }
      strings = chord[:strings].to_a.first(5)
      if strings.length == 5
        harmony_attributes["data-playtab-strings"] = strings.map { |value| value.to_i }.join(",")
      end
      if chord[:first_fret].to_i.positive?
        harmony_attributes["data-playtab-first-fret"] = chord[:first_fret].to_i
      end
      if chord[:string].to_i.between?(0, 4)
        harmony_attributes["data-playtab-string"] = chord[:string].to_i
      end
      xml.harmony(harmony_attributes) do
        xml.root do
          xml.send("root-step", root)
          xml.send("root-alter", alter) if alter
        end
        xml.kind(text: suffix) { xml.text "major" }
        xml.offset tef2_to_xml_duration(position) if position.to_i.positive?
        xml.staff staff
      end
    end

    # Tabledit-family TEFs store 5th-string frets relative to the open
    # 5th string while strings 1-4 are already capo-relative; printed
    # tabs show the 5th string capo-relative as well. Verified against
    # the printed Brainjo corpus on every capo file: subtracting the
    # capo from 5th-string frets makes all six mismatched files exact
    # and leaves the other eleven capo files unchanged.
    def self.pitch_fret(string_index, fret, capo)
      return fret unless capo.to_i.positive? && string_index == 4
      fret >= capo ? fret - capo : fret
    end

    # The fret number shown. Without a 5th-string capo, a fretted 5th-string
    # note shows its neck fret, as TablEdit prints it (2 frets above the
    # 5th string's nut is 7); every mismatched no-capo file in the printed
    # corpus differs by exactly this. Its pitch still comes from pitch_fret.
    # A fret TablEdit keeps below the 5th-string capo shows its neck fret
    # too, as TablEdit shows it.
    # A nil capo means the part has no banjo 5th string (another instrument).
    def self.display_fret(string_index, fret, capo)
      return fret if capo.nil?
      return fret + FIFTH_STRING_NUT if string_index == 4 && fret.between?(1, capo - 1)
      return pitch_fret(string_index, fret, capo) if capo.positive? || string_index != 4

      fret.positive? ? fret + FIFTH_STRING_NUT : fret
    end

    # A fretted 5th-string note below the 5th-string capo is shown at its
    # neck fret although the 5th string is otherwise numbered from the capo;
    # the preview plays it from this, and TEF export reads TablEdit's fret
    # back from it.
    def self.write_below_fifth_capo(xml, string_index, fret, capo)
      return unless capo && string_index == 4 && fret.between?(1, capo - 1)

      xml.send("other-technical") { xml.text "TEF below fifth capo #{fret}" }
    end

    def self.tef2_to_xml_duration(tef2_ticks)
      # TEF2: 256 ticks per quarter
      # XML: 960 divisions per quarter
      (tef2_ticks * DIVISIONS / TEF2_TICKS_PER_QUARTER).round
    end

    def self.tef2_ticks_per_measure(time_sig)
      TEF2_TICKS_PER_QUARTER * time_sig[:numerator] * 4 / time_sig[:denominator]
    end

    def self.write_rest(xml, duration, staff: 1)
      xml.note do
        xml.rest
        xml.duration duration
        xml.voice 1
        xml.staff staff
      end
    end

    def self.write_note_notation(xml, note, technique_pairs, slide_pairs, tie_pairs, tuning, capo: 0)
      string = note[:string]  # 0-based, 0 = highest
      fret = note[:fret]
      tef2_dur = note[:tef2_duration]
      component_idx = note[:component_index]
      is_chord = note[:is_chord]

      xml_duration = tef2_to_xml_duration(tef2_dur)

      # Written pitches follow the frets shown in the tablature: relative to
      # the capo (which alphaTab adds from the TAB staff details), so the
      # notation matches the tablature note for note.
      note_pitch = tuning[string] + pitch_fret(string, fret, capo)

      pair_key = [ string, component_idx ]
      pair = technique_pairs[pair_key]
      slide = slide_pairs[pair_key]
      tie = tie_pairs[pair_key]

      xml.note do
        xml.chord if is_chord
        xml.pitch do
          xml.step pitch_step(note_pitch)
          xml.octave pitch_octave(note_pitch)
          xml.alter pitch_alter(note_pitch)
        end

        xml.duration xml_duration
        xml.voice(note[:voice].to_i.positive? ? note[:voice] : 1)
        xml.type note_type(xml_duration)
        write_time_modification(xml, note)
        xml.staff 1
        write_notehead(xml, note)

        write_note_notations(xml, note, pair, slide, tie, tab: false, capo: capo)
      end
    end

    def self.write_note_tab(xml, note, technique_pairs, slide_pairs, tie_pairs, annotations, strings, tuning, capo: 0)
      string = note[:string]  # 0-based, 0 = highest
      fret = note[:fret]
      tef2_dur = note[:tef2_duration]
      component_idx = note[:component_index]
      is_chord = note[:is_chord]

      xml_duration = tef2_to_xml_duration(tef2_dur)

      pair_key = [ string, component_idx ]
      pair = technique_pairs[pair_key]
      slide = slide_pairs[pair_key]
      tie = tie_pairs[pair_key]

      xml.note do
        xml.chord if is_chord
        # Tablature staff: pitch is not used, but some importers expect it
        # Use the same pitch as notation staff
        note_pitch = tuning[string] + pitch_fret(string, fret, capo)
        xml.pitch do
          xml.step pitch_step(note_pitch)
          xml.octave pitch_octave(note_pitch)
          xml.alter pitch_alter(note_pitch)
        end

        xml.duration xml_duration
        xml.voice(note[:voice].to_i.positive? ? note[:voice] : 1)
        xml.type note_type(xml_duration)
        write_time_modification(xml, note)
        xml.stem "none"  # Tab stems are hidden
        xml.staff 2
        write_notehead(xml, note)

        write_note_notations(xml, note, pair, slide, tie, tab: true, annotations: annotations, capo: capo)
      end
    end

    # The grace notes of a chord's notes come before its first note: written
    # between two of them, a grace note would split the chord.
    def self.write_chord_graces(xml, notes, index, tuning, staff:, capo:)
      return if notes[index][:is_chord]

      chord = [ notes[index] ] + notes[(index + 1)..].take_while { |member| member[:is_chord] }
      chord.select { |member| member[:grace] }.each { |member| write_grace_note(xml, member, tuning, staff: staff, capo: capo) }
    end

    def self.write_grace_note(xml, note, tuning, staff:, capo: 0)
      string = note[:string]
      fret = note[:grace_note_fret].to_i
      note_pitch = tuning[string] + pitch_fret(string, fret, capo)

      xml.note do
        xml.grace(slash: "yes")
        xml.pitch do
          xml.step pitch_step(note_pitch)
          xml.octave pitch_octave(note_pitch)
          xml.alter pitch_alter(note_pitch)
        end
        # In the beat's voice, where alphaTab can join grace and note.
        xml.voice note[:chord_voice] || voice_of(note)
        xml.staff staff
        transition = grace_transition(note, capo)
        xml.notations do
          xml.slide(type: "start", number: note[:component_index]) if transition == "slide"
          xml.technical do
            # String and fret belong to the tablature. On the untuned
            # notation staff, alphaTab would read string 1 as a fretted note.
            if staff == 2
              xml.string(string + 1)
              xml.fret display_fret(string, fret, capo)
              write_below_fifth_capo(xml, string, fret, capo)
            end
            xml.send(transition, type: "start", number: note[:component_index]) if transition && transition != "slide"
            if note[:grace_note_effect].to_i.positive?
              xml.send("other-technical") { xml.text "TEF grace effect #{note[:grace_note_effect]}" }
            end
          end
        end
      end
    end

    # How TablEdit's grace effect joins a grace note to its note: 1 slurs it
    # in (a hammer-on or pull-off, by the frets), 2 slides into it. The
    # others (a bracket, a double grace) stay metadata. A grace at the same
    # fret is not drawn, nor one before a chord note of another voice than
    # its chord (the grace's). The slide is a MusicXML notation, where
    # alphaTab reads it (and TEF export does not: the grace effect is its
    # source).
    def self.grace_transition(note, capo)
      effect = note[:grace_note_effect].to_i
      return unless note[:grace] && [ 1, 2 ].include?(effect) && (note[:chord_voice] || voice_of(note)) == voice_of(note)

      string = note[:string]
      grace = note[:grace_note_fret].to_i
      fret = note[:fret].to_i
      shown = display_fret(string, grace, capo) <=> display_fret(string, fret, capo)
      return unless shown.nonzero? && shown == (pitch_fret(string, grace, capo) <=> pitch_fret(string, fret, capo))
      return "slide" if effect == 2

      shown.negative? ? "hammer-on" : "pull-off"
    end

    def self.write_time_modification(xml, note)
      return unless note[:tuplet]

      xml.send("time-modification") do
        xml.send("actual-notes", 3)
        xml.send("normal-notes", 2)
      end
    end

    def self.write_note_notations(xml, note, pair, slide, tie, tab:, annotations: {}, capo: 0)
      grace = grace_transition(note, capo)
      xml.notations do
        xml.tied(type: tie[:is_start] ? "start" : "stop", number: tie[:number]) if tie
        xml.slide(type: "stop", number: note[:component_index]) if grace == "slide"
        # A slide is a MusicXML notation, where alphaTab and Playtab's editor
        # read it (inside <technical> it was ignored).
        xml.slide(type: slide[:is_start] ? "start" : "stop", number: slide[:number]) if slide
        if note[:effect1].to_i == 14 || note[:effect2].to_i >> 4 == 3 || note[:effect3].to_i == 3 || tef3_strum?(note)
          xml.arpeggiate(direction: "down")
        end
        if note[:effect1].to_i == 10
          xml.ornaments { xml.send("wavy-line") }
        elsif note[:effect1].to_i == 11
          xml.ornaments { xml.tremolo 1 }
        end
        if note[:effect2].to_i & 0x0F == 7
          xml.articulations { xml.staccato }
        end
        xml.technical do
          if tab
            xml.string(note[:string] + 1)
            xml.fret display_fret(note[:string], note[:fret], capo)
            write_below_fifth_capo(xml, note[:string], note[:fret], capo)
          end

          # The grace note's transition ends here, before this note's own
          # transitions start.
          xml.send(grace, type: "stop", number: note[:component_index]) if grace && grace != "slide"
          Array(pair).sort_by { |item| item[:is_start] ? 1 : 0 }.each do |item|
            xml.send(item[:kind], type: item[:is_start] ? "start" : "stop", number: item[:number])
          end
          # A note "tied" from another fret is not struck, so it never
          # sounds (TablEdit neither prints its fret nor plays it): pulling
          # off from it is a left-hand pluck of the note it pulls off to, and
          # after a bend it is the bend held. It is drawn as a ghost note and
          # not played.
          if tab && note[:untied_from_previous] && !note[:slide_arrival]
            xml.send("other-technical") { xml.text "Playtab silent" }
          end
          write_bend_technical(xml, note)
          write_effect_technical(xml, note, tab: tab)
          write_modern_fingerings(xml, note) if tab

          # TEF2 stores these as annotation payloads rather than as fret
          # extensions.  Verified codes become visible fingerings; suppressed
          # codes have no useful visible meaning; other codes remain explicit
          # technical metadata.
          ann = annotations[note[:index]] if tab
          # A code shown like another one (18 and 3 both show a 2), placed
          # above, or not shown is kept so TEF2 export writes it back; codes
          # 2-6 come back from their fingering, others from their label.
          shown = ann && (SUPPRESSED_ANNOTATIONS.include?(ann) || FINGERING_ANNOTATIONS.key?(ann) || placed_fingering(ann))
          xml.send("other-technical") { xml.text "TEF annotation #{ann}" } if shown && !(2..6).cover?(ann)
          if tab && ann && !SUPPRESSED_ANNOTATIONS.include?(ann)
            if ann == 6
              xml.send("other-technical") { xml.text "TEF fingering T" }
            elsif (finger = FINGERING_ANNOTATIONS[ann])
              xml.fingering(enclosure: "circle") { xml.text finger }
            elsif (finger = placed_fingering(ann))
              xml.fingering(enclosure: "circle", placement: "above") { xml.text finger }
            else
              xml.send("other-technical") { xml.text "TEF fingering code #{ann}" }
            end
          end
        end
      end
    end

    # TablEdit 3 effects follow MuseScore's TablEdit importer: a ghost note
    # is secondary effect 4 or combination effect 9, and a muted note
    # (primary 8) is drawn like a dead note (primary 15).
    def self.write_notehead(xml, note)
      modern = note[:modern_tabledit]
      if note[:effect2].to_i & 0x0F == 4 || note[:effect3].to_i == 9
        xml.notehead(parentheses: "yes") { xml.text "normal" }
      elsif note[:effect1].to_i == 15 || (modern ? note[:effect1].to_i == 8 : note[:effect3].to_i == 10)
        xml.notehead { xml.text "x" }
      end
    end

    # A brush (combination 5, and in TablEdit 3 also primary 5) or a
    # TablEdit 3 rasgueado (secondary 3), drawn as a strum like a roll.
    def self.tef3_strum?(note)
      note[:effect3].to_i == 5 || (note[:modern_tabledit] && (note[:effect1].to_i == 5 || note[:effect2].to_i == 3))
    end

    def self.write_effect_technical(xml, note, tab: false)
      effect1 = note[:effect1].to_i
      effect2 = note[:effect2].to_i
      effect3 = note[:effect3].to_i

      case effect1
      when 6
        xml.harmonic { xml.natural }
      when 7
        xml.harmonic { xml.artificial }
      when 9
        xml.method_missing(:tap)
      end

      case effect3
      when 6
        xml.harmonic { xml.natural }
      when 7
        xml.harmonic { xml.artificial }
      end

      low = effect2 & 0x0F
      high = (effect2 >> 4) & 0x0F
      metadata = []
      # Primary effects that share a rendering with another, so export can
      # tell them apart.
      metadata << "TEF brush" if note[:modern_tabledit] && effect1 == 5
      metadata << "TEF muted" if note[:modern_tabledit] && effect1 == 8
      metadata << "TEF let ring" if low == 1 || high == 8 || effect3 == 8
      metadata << "TEF slap" if low == 2
      metadata << "TEF fade in" if low == 8
      metadata << "TEF fade out" if low == 9
      metadata << "TEF grace effect #{note[:grace_note_effect]}" if note[:grace_note_effect].to_i.positive? && note[:grace]
      metadata << "TEF effect1 #{effect1}" unless (0..15).cover?(effect1)
      metadata << "TEF effect2 #{low}" unless [ 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15 ].include?(low)
      metadata << "TEF effect3 #{effect3}" if note[:effect3] && !(0..11).cover?(effect3)
      metadata.concat(tef3_note_metadata(note)) if tab && note[:modern_tabledit]
      metadata.concat(tef2_note_metadata(note)) if tab && !note[:modern_tabledit]
      held = note[:own_duration] || note[:held_ticks]
      metadata << "TEF held #{held}" if tab && held && held != note[:tef2_duration]
      metadata << "TEF legato #{note[:unconnected_legato]}" if tab && note[:unconnected_legato]
      metadata << "TEF voice #{note[:original_voice]}" if tab && note[:original_voice]
      metadata << "TEF slide" if tab && note[:unconnected_slide]
      metadata.uniq.each { |value| xml.send("other-technical") { xml.text value } }
    end

    # TablEdit 3 note fields that Playtab does not render yet. They ride on
    # the tab note as metadata so TEF3 export writes the same bytes back:
    # the raw secondary effects (their rendered forms above are ambiguous or
    # lossy), a dynamic other than TablEdit's default level 2, a stroke (the
    # preview draws the thumb stroke as a T), and where a fingering in the
    # notation is placed.
    def self.tef3_note_metadata(note)
      metadata = []
      metadata << "TEF effect2 #{note[:effect2]}" if note[:effect2].to_i.positive?
      metadata << "TEF effect3 #{note[:effect3]}" if note[:effect3].to_i.positive?
      metadata << "TEF dynamic #{note[:dynamic]}" if note[:dynamic] && note[:dynamic].to_i != 2
      metadata << "TEF stroke #{note[:stroke]}" if note[:stroke].to_i.positive?
      metadata << "TEF fingering placement #{note[:notation_fingering_placement]}" if note[:notation_fingering_placement].to_i.positive?
      metadata << "TEF effect setting #{note[:effect_setting]}" if note[:effect_setting].to_i.positive?
      metadata << "TEF tied from previous" if note[:untied_from_previous]
      metadata
    end

    # TEF2 note fields with no rendering of their own (or one shared with
    # another value) ride on the tab note so TEF2 export writes the same
    # bytes back: secondary and combination effects, a dynamic other than
    # the default 2, primary effects 5 and 8, and a chord member's own
    # duration code (with the length it was written at, so an edit wins).
    def self.tef2_note_metadata(note)
      metadata = []
      metadata << "TEF effect2 #{note[:effect2]}" if note[:effect2].to_i.positive?
      metadata << "TEF effect3 #{note[:effect3]}" if note[:effect3].to_i.positive?
      metadata << "TEF dynamic #{note[:dynamic]}" if note[:dynamic] && note[:dynamic].to_i != 2
      metadata << "TEF effect1 #{note[:effect1]}" if [ 5, 8 ].include?(note[:effect1].to_i)
      # Export reads the length the note is held for (see "TEF held").
      held = note[:own_duration] || note[:held_ticks]
      length = held && held != note[:tef2_duration] ? held : note[:tef2_duration]
      code = note[:duration_code]
      if code && code != FullParser.duration_code_for(length, tuplet: FullParser.tuplet_duration?(code))
        metadata << "TEF duration code #{code} of #{length}"
      end
      metadata
    end

    # TEF2 stores its optional "LYRICS & CHORDS" page as free text rather
    # than as note-aligned lyric events. Keep it in standard MusicXML metadata
    # so the frontend can render it as a separate section below the score.
    # TablEdit clef, middle-C and 5th-string capo bytes that Playtab does not
    # render are kept alongside it so TEF3 export can write them back.
    # TablEdit's Title Information: the title and subtitle where the editor
    # and alphaTab read them, copyright as <rights>, the link as <source>,
    # and the free-text comments kept as written.
    def self.write_identification(xml, lyrics_text, instrument, parsed = {})
      clean = ->(key) { parsed[key].to_s.delete("\0").strip }
      xml.work { xml.send("work-title", clean.(:title)) } unless clean.(:title).empty?
      fields = {}
      fields["playtab-tef-comment"] = clean.(:comment) unless clean.(:comment).empty?
      # TablEdit's order of the instruments written as parts (the banjo part
      # comes first here), so TEF export can restore it.
      if parsed[:other_parts].to_a.any?
        fields["playtab-tef-instrument-order"] = ([ parsed[:instrument_index].to_i ] + parsed[:other_parts].map { |part| part[:instrument_index].to_i }).join(",")
      end
      fields["playtab-lyrics"] = lyrics_text.delete("\0") unless lyrics_text.empty?
      fields["playtab-tef-aligned-lyrics"] = instrument[:aligned_lyrics] unless instrument[:aligned_lyrics].to_s.empty?
      fields["playtab-tef-clef"] = instrument[:clef].to_s if instrument[:clef].to_i.positive?
      fields["playtab-tef-middle-c"] = instrument[:middle_c].to_s if instrument[:middle_c].to_i.positive?
      # The 5th-string capo byte normally equals the capo; a few files set
      # its 0x10 bit as well (meaning unknown), so keep any other value.
      fields["playtab-tef-output"] = instrument[:output].to_s if instrument[:output] && instrument[:output].to_i != 0x0710
      fields["playtab-tef-banjo5"] = instrument[:banjo5].to_s if instrument[:banjo5] && instrument[:banjo5].to_i != instrument[:capo].to_i
      # A 5th-string capo not aligned with the main capo (or none under a
      # capo), as the neck fret Playtab's Score settings uses.
      if instrument[:banjo5] && (instrument[:banjo5].to_i & 0x0F) != instrument[:capo].to_i
        fifth = instrument[:banjo5].to_i & 0x0F
        fields["playtab-fifth-string-capo"] = fifth.zero? ? "none" : (fifth + 5).to_s
      end
      unless fields.empty? && clean.(:copyright).empty? && clean.(:internet_link).empty?
        xml.identification do
          xml.rights clean.(:copyright) unless clean.(:copyright).empty?
          xml.source clean.(:internet_link) unless clean.(:internet_link).empty?
          unless fields.empty?
            xml.miscellaneous do
              fields.each { |name, value| xml.send("miscellaneous-field", name: name) { xml.text value } }
            end
          end
        end
      end
      return if clean.(:subtitle).empty?

      xml.credit(page: "1") do
        xml.send("credit-type", "subtitle")
        xml.send("credit-words", clean.(:subtitle))
      end
    end

    def self.write_bend_technical(xml, note)
      effect = note[:effect1].to_i
      return unless [ 4, 12, 13 ].include?(effect)

      # TablEdit effect 4 is the quarter bend shown in the Cluck Ol' Hen
      # source PDF. Effects 12/13 are the standard whole-tone bend and
      # bend-release values used by other TEF3 files. A bend and release is
      # written as Playtab's editor writes it: the bend, then its release (a
      # lone <bend> with <release/> reads as a pre-bend released).
      alter = effect == 4 ? 0.5 : note[:bend_semitones] || 2
      xml.bend { xml.send("bend-alter", alter) }
      return unless effect == 13

      xml.bend do
        xml.send("bend-alter", alter)
        xml.release
      end
    end

    def self.write_modern_fingerings(xml, note)
      # TablEdit's pick strokes, drawn by alphaTab under the note.
      xml.send("up-bow") if note[:stroke].to_i == PICK_UP
      xml.send("down-bow") if note[:stroke].to_i == PICK_DOWN
      fingerings = Array(note[:fingerings]).dup
      return if fingerings.empty?

      fingerings.each do |fingering|
        if fingering.is_a?(String)
          xml.send("other-technical", "TEF fingering #{fingering}")
        else
          # TablEdit's left-hand finger 0 is the thumb, shown as a circled T.
          xml.fingering(enclosure: "circle") { xml.text fingering.zero? ? "T" : fingering }
        end
      end
    end

    # TablEdit 3 byte 7 stroke values for a flatpick upstroke and downstroke.
    PICK_UP = 3
    PICK_DOWN = 4

    # The neck fret at the 5th string's nut.
    FIFTH_STRING_NUT = 5

    # alphaTab connects a hammer-on or pull-off to a note at most 3 bars on.
    LEGATO_BAR_REACH = 3

    # Bars can be longer than 4/4, so order by bar, then by position in it.
    def self.in_time_order(notes)
      notes.each_with_index.sort_by { |note, index| [ note[:measure], note[:position], index ] }.map(&:first)
    end

    # Whether a note can join another voice: nothing else sounds with it in
    # its own voice (it is not part of a chord there), and no note of the
    # other voice overlaps it.
    def self.fits_voice?(note, voice, notes)
      start = note[:position]
      finish = start + note[:tef2_duration].to_i
      notes.none? do |other|
        next false if other.equal?(note) || other[:measure] != note[:measure]

        other_finish = other[:position] + other[:tef2_duration].to_i
        (voice_of(other) == voice_of(note) && other[:position] == start) ||
          (voice_of(other) == voice && other[:position] < finish && start < other_finish)
      end
    end

    def self.voice_of(note)
      note[:voice].to_i.positive? ? note[:voice].to_i : 1
    end

    def self.build_technique_pairs(notes_by_string)
      pairs = {}
      all_notes = notes_by_string.values.flatten

      notes_by_string.each do |string, string_notes|
        ordered_notes = in_time_order(string_notes)

        # For each technique note, find the next note on the same string
        ordered_notes.each_with_index do |note, i|
          effect = legato_effect(note)
          next unless effect

          # Find destination note (next note on same string with tef2_duration > 0)
          dest = ordered_notes[(i + 1)..].find { |n| n[:tef2_duration] > 0 }
          # A mark that cannot be drawn (no note within reach, the next note
          # in another voice, or the same fret) is kept as metadata so TEF
          # export writes it back.
          primary = [ note[:technique], note[:effect1] ].find { |value| [ 1, 2 ].include?(value.to_i) }
          note[:unconnected_legato] = primary if primary
          reachable = dest && dest[:measure] - note[:measure] <= LEGATO_BAR_REACH
          # alphaTab joins a hammer-on or pull-off only within one voice.
          # Where a file splits one line across two voices (thumb notes stems
          # down, say), the note it ends on moves to the first note's voice
          # when it fits there; export restores the voice.
          if reachable && voice_of(dest) != voice_of(note) && fits_voice?(dest, voice_of(note), all_notes)
            dest[:original_voice] ||= voice_of(dest)
            dest[:voice] = voice_of(note)
          end
          next unless reachable && voice_of(dest) == voice_of(note)

          # TEF2 and modern TablEdit use the legato effect values for a
          # shared hammer/pull marker. The effect value is not a reliable
          # direction field across files, so use the written fret movement.
          # Same-fret markers are ambiguous and are not emitted as H/PO.
          kind = if dest[:fret].to_i > note[:fret].to_i
            "hammer-on"
          elsif dest[:fret].to_i < note[:fret].to_i
            "pull-off"
          end
          next unless kind
          # A TEF3 note can also store the mark as a secondary effect, which
          # is drawn the same way. Its primary legato then stays metadata so
          # export can tell which field the drawn mark came from.
          note.delete(:unconnected_legato) unless note[:modern_tabledit] && secondary_legato?(note)
          pair_num = note[:component_index]

          # A note in a chain (0 h 2 p 0) ends one span and starts the next.
          (pairs[[ string, note[:component_index] ]] ||= []) << { kind: kind, number: pair_num, is_start: true }
          (pairs[[ string, dest[:component_index] ]] ||= []) << { kind: kind, number: pair_num, is_start: false }
        end
      end

      pairs
    end

    def self.legato_effect(note)
      [ note[:technique], note[:effect1], note[:effect3], note[:effect2].to_i >> 4 ].find { |value| [ 1, 2 ].include?(value.to_i) }
    end

    def self.secondary_legato?(note)
      [ note[:effect3], note[:effect2].to_i >> 4 ].any? { |value| [ 1, 2 ].include?(value.to_i) }
    end

    def self.build_slide_pairs(notes_by_string)
      pairs = {}

      notes_by_string.each do |string, string_notes|
        ordered_notes = in_time_order(string_notes)
        ordered_notes.each_with_index do |note, index|
          next unless note[:effect1].to_i == 3

          destination = ordered_notes[(index + 1)..].find { |candidate| candidate[:tef2_duration].to_i.positive? }
          # A slide from the string's last note has nothing to slide to; it
          # is kept as metadata so TEF export writes it back.
          unless destination
            note[:unconnected_slide] = true
            next
          end

          number = note[:component_index]
          pairs[[ string, note[:component_index] ]] = { number: number, is_start: true }
          pairs[[ string, destination[:component_index] ]] = { number: number, is_start: false }
        end
      end

      pairs
    end

    def self.build_tie_pairs(notes_by_string)
      pairs = {}

      notes_by_string.each do |string, string_notes|
        ordered_notes = in_time_order(string_notes)
        # A string's first note can be flagged as tied although nothing
        # comes before it; keep the flag for export like any other odd tie.
        ordered_notes.first[:untied_from_previous] = true if ordered_notes.first&.dig(:tied_from_previous)
        ordered_notes.each_with_index do |note, index|
          next unless note[:tie]

          destination = ordered_notes[(index + 1)..].find { |candidate| candidate[:tef2_duration].to_i.positive? }
          next unless destination
          # A tie joins two notes of one pitch. TablEdit sometimes flags a
          # note at another fret as tied from the one before (MuseScore's
          # importer ties them anyway); that is kept as TEF metadata for
          # export, not drawn as a tie.
          if destination[:fret] != note[:fret]
            destination[:untied_from_previous] = true
            # A slide's arrival note is not picked anyway; it is drawn as it is.
            destination[:slide_arrival] = true if note[:effect1].to_i == 3
            # A bend (or bend and release) tied to a higher fret bends up to
            # it and holds there.
            if [ 12, 13 ].include?(note[:effect1].to_i) && destination[:fret] > note[:fret]
              note[:bend_semitones] = destination[:fret] - note[:fret]
            end
            next
          end

          number = note[:component_index]
          pairs[[ string, note[:component_index] ]] = { number: number, is_start: true }
          pairs[[ string, destination[:component_index] ]] = { number: number, is_start: false }
        end
      end

      pairs
    end

    PITCH_COMPONENTS = [
      [ "C", 0 ], [ "D", -1 ], [ "D", 0 ], [ "E", -1 ],
      [ "E", 0 ], [ "F", 0 ], [ "G", -1 ], [ "G", 0 ],
      [ "A", -1 ], [ "A", 0 ], [ "B", -1 ], [ "B", 0 ]
    ].freeze

    def self.pitch_step(midi_pitch)
      PITCH_COMPONENTS[midi_pitch % 12][0]
    end

    def self.pitch_alter(midi_pitch)
      PITCH_COMPONENTS[midi_pitch % 12][1]
    end

    def self.pitch_octave(midi_pitch)
      # MusicXML numbers middle C (MIDI 60) as octave 4.
      (midi_pitch / 12) - 1
    end

    def self.note_type(duration_ticks)
      case duration_ticks
      when DIVISIONS * 4 then "whole"
      when DIVISIONS * 2 then "half"
      when DIVISIONS then "quarter"
      when DIVISIONS / 2 then "eighth"
      when DIVISIONS / 4 then "16th"
      when DIVISIONS / 8 then "32nd"
      else "quarter"
      end
    end
  end
end
