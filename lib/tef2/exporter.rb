# frozen_string_literal: true

require "nokogiri"

module Tef2
  # Writes the bounded score documents used by Playtab as TEF files. The
  # writers deliberately keep the file format small and deterministic: one
  # five-string track, one voice, and the notes/metadata that the native
  # importers can read back without another converter.
  class Exporter
    class Invalid < StandardError; end

    TEF2 = "tef2"
    TEF3 = "tef3"
    MAX_MEASURES = 512
    TEF2_TICKS_PER_QUARTER = 256
    TEF3_UNITS_PER_QUARTER = 16
    # TablEdit's default note dynamic; nearly every note in real files has it.
    DEFAULT_DYNAMIC = 2
    # The most strings another instrument's part may have in a TEF export.
    MAX_OTHER_STRINGS = 12
    DEFAULT_INSTRUMENT = { midi_voice: 105, midi_bank: 0, capo: 0, banjo5: 0, clef: 0, middle_c: 0, output: 0x0710 }.freeze
    # TEF metadata written by the importer that export reads back. A silent
    # note needs no field of its own: TEF stores it as the tie it came from.
    CONSUMED_METADATA = /\A(?:Playtab silent|TEF (?:fingering .+|annotation \d+|duration code \d+ of \d+|effect[123] \d+|dynamic \d+|stroke \d+|effect setting \d+|held \d+|tied from previous|legato [12]|voice [12]|slide|grace effect \d+|below fifth capo \d+|let ring|slap|fade (?:in|out)|brush|muted))\z/

    def self.chord_values(chord)
      values = chord[:strings].to_a.first(5)
      return Array.new(5, 0) unless values.length == 5

      values.map { |fret| fret.to_i.negative? ? 0xFF : fret.to_i.clamp(0, 31) }
    end

    def self.export(document, version: TEF2)
      # TEF2 holds one part: the banjo part being edited.
      model = Model.from(document, version.to_s == TEF2)
      bytes = case version.to_s
      when TEF2 then LegacyWriter.build(model)
      when TEF3 then TableditWriter.build(model)
      else raise Invalid, "Unsupported TEF export version."
      end
      warnings = model.warnings.dup
      if version.to_s == TEF2 && model.texts.map { |text| LegacyWriter.text_key(text) }.uniq.length > LegacyWriter::MAX_TEXTS
        warnings << "TEF2 holds #{LegacyWriter::MAX_TEXTS} different texts; the others are left out."
      end
      if version.to_s == TEF2 && model.texts.any? { |text| text[:text].to_s.bytesize > LegacyWriter::MAX_TEXT_BYTES }
        warnings << "TEF2 keeps texts to #{LegacyWriter::MAX_TEXT_BYTES} characters; longer ones are shortened."
      end
      if version.to_s == TEF2 && model.notes.any? { |note| note[:voice] == 2 }
        warnings << "TEF2 export writes the second voice's notes into the first voice."
      end
      if version.to_s == TEF2 && (model.score_marks.any? || model.fingering_marks.any?)
        warnings << "TEF2 export leaves out TablEdit palette marks."
      end
      if version.to_s == TEF2 && model.tempo_changes.any? { |change| change[:duration].to_i.positive? }
        warnings << "TEF2 has no gradual tempo changes; each one is written as a change at its start."
      end
      if version.to_s == TEF2 && model.reading_list.any? && !LegacyWriter.repeat_table?(model.reading_list)
        warnings << "TEF2 export writes the measures in written order; repeats, endings and jumps are not represented."
      end
      { bytes: bytes, warnings: warnings.uniq, version: version.to_s }
    rescue Nokogiri::XML::SyntaxError
      raise Invalid, "Imported MusicXML is invalid."
    end

    class Model
      attr_reader :title, :tempo, :tuning, :measures, :notes, :texts, :chords, :lyrics, :aligned_lyrics, :warnings, :title_information, :instrument, :reading_list, :keys, :fingering_marks,
                  :score_marks, :tempo_changes, :other_parts, :instrument_order, :tef2_marks, :repeats_kept

      def self.from(document, edited_banjo = false)
        unless document.is_a?(Hash)
          raise Invalid, "Score must be an object."
        end

        document["version"].to_i == 1 ? from_native(document) : from_musicxml(document, edited_banjo: edited_banjo)
      end

      def self.from_native(document)
        raise Invalid, "Unsupported score version." unless document["version"] == 1
        measures = document["measures"]
        raise Invalid, "Native score has no measures." unless measures.is_a?(Array) && measures.any?

        notes = []
        # Native scores write fretted 5th-string notes at their neck fret;
        # older ones counted from the 5th string's own nut, as TEF does.
        neck = document["fretConvention"] == "fifth-string-neck"
        normalized_measures = measures.each_with_index.map do |measure, measure_index|
          beats = measure["beats"]
          unless beats.is_a?(Array) && [ 4, 8, 16 ].include?(beats.length)
            raise Invalid, "Native score contains an unsupported measure."
          end
          beat_ticks = TEF2_TICKS_PER_QUARTER * 4 / beats.length
          measure_ticks = TEF2_TICKS_PER_QUARTER * 4
          note_durations = { "q" => measure_ticks / 4, "8" => measure_ticks / 8, "16" => measure_ticks / 16 }
          beats.each_with_index do |beat, beat_index|
            Array(beat["notes"]).each do |note|
              notes << {
                measure: measure_index,
                position: beat_index * beat_ticks,
                duration: note_durations.fetch(note["duration"], beat_ticks),
                string: note["string"].to_i - 1,
                fret: neck && note["string"].to_i == 5 ? tef_fifth_string_fret(note["fret"].to_i, 0) : note["fret"].to_i,
                effect1: 0,
                effect2: 0,
                effect3: 0,
                annotation: nil,
                fingering: nil,
                tie: false,
                tuplet: false,
                grace: false
              }
            end
            notes
          end
          { numerator: 4, denominator: 4 }
        end
        raise Invalid, "The score must contain at least one note." if notes.empty?

        new(
          title: document["title"].to_s,
          tempo: document["tempo"].to_i,
          tuning: document["tuning"],
          measures: normalized_measures,
          notes: notes,
          texts: [],
          chords: [],
          lyrics: nil,
          warnings: []
        )
      end

      def self.from_musicxml(document, edited_banjo: false)
        source = document["source"]
        raise Invalid, "Imported MusicXML is invalid." unless source.is_a?(String)
        xml = Nokogiri::XML::Document.parse(source) { |config| config.strict.nonet }
        xml.remove_namespaces!
        # Strict parsing rejects a document without a root.
        raise Invalid, "Imported MusicXML root is missing." unless xml.root.name == "score-partwise"

        # The banjo part: the first with five staff lines (a score can hold
        # other instruments' parts too).
        parts = xml.xpath("/score-partwise/part")
        # Drum parts play on MIDI channel 10; a five-line drum kit is no banjo.
        drum = ->(candidate) { xml.at_xpath("//score-part[@id='#{candidate['id']}']/midi-instrument/midi-channel")&.text.to_i == 10 }
        five_lines = ->(candidate) { candidate.at_xpath(".//staff-details/staff-lines")&.text&.strip == "5" && !drum.call(candidate) }
        part = parts.find(&five_lines) || parts.reject(&drum).first || parts.first
        # The banjo part chosen for editing in Playtab, when asked for.
        edited_id = xml.at_xpath("//miscellaneous-field[@name='playtab-edited-part']")&.text.to_s.strip
        edited = edited_banjo && parts.find { |candidate| candidate["id"] == edited_id }
        part = edited if edited && five_lines.call(edited)
        raise Invalid, "Imported MusicXML has no part." unless part
        # A score with no five-string part (a tenor banjo or guitar tab) has
        # its first part as the main one, with that part's strings.
        part_strings = part.at_xpath(".//staff-details/staff-lines")&.text.to_i
        part_strings = 5 unless part_strings.between?(1, MAX_OTHER_STRINGS)
        measure_nodes = part.xpath("./measure")
        raise Invalid, "Imported MusicXML has no measures." if measure_nodes.empty? || measure_nodes.length > MAX_MEASURES

        measures = []
        keys = []
        notes = []
        texts = []
        chords = []
        warnings = []
        divisions = 1
        target_staff = measure_nodes.any? { |measure| measure.xpath("./note[staff='2']").any? } ? "2" : nil
        # The tablature staff's voices by number: the second is TablEdit's
        # lower voice, whatever its MusicXML number. Counted over the whole
        # staff, since a measure can hold only the lower voice or start with it.
        tab_note = ->(note) { target_staff ? note.at_xpath("./staff")&.text == target_staff : note.at_xpath("./notations/technical/string") }
        voice_order = measure_nodes.flat_map { |measure| measure.xpath("./note").select(&tab_note) }
          .map { |note| note.at_xpath("./voice")&.text || "1" }.uniq.sort_by { |voice| [ voice.to_i, voice ] }
        tuning = nil
        tempo = nil
        seen_texts = {}
        seen_chords = {}
        fingering_marks = []
        score_marks = []
        tef2_marks = []
        tempo_changes = []
        instrument = read_instrument(xml, measure_nodes.first, part["id"])
        # Only a banjo has a 5th-string capo.
        instrument = instrument.merge(banjo5: 0) unless part_strings == 5
        capo = instrument[:capo]
        lost_graces = 0

        measure_nodes.each_with_index do |measure, measure_index|
          divisions = measure.at_xpath("./attributes/divisions")&.text.to_i.positive? ? measure.at_xpath("./attributes/divisions").text.to_i : divisions
          signature = time_signature(measure, measures.last || { numerator: 4, denominator: 4 })
          measures << signature
          fifths = measure.at_xpath("./attributes/key/fifths")&.text
          keys << (fifths ? fifths.to_i.clamp(-7, 7) : keys.last || 0)
          tuning ||= read_tuning(measure, strings: part_strings)
          tempo ||= read_tempo(measure)

          measure.xpath("./direction/direction-type/words").each do |words|
            text = words.text.strip
            # A legacy "Capo N" direction is the capo itself, not a text.
            next if measure_index.zero? && capo.positive? && text.match?(/\ACapo \d+\z/i)
            # D.C., D.S., To Coda and Fine are playback marks, not texts.
            next if words.parent.parent.at_xpath("./sound[@dacapo or @dalsegno or @tocoda or @fine or @segno or @coda]")
            position = xml_ticks(words.parent.parent.at_xpath("./offset")&.text.to_i, divisions)
            string = metadata_string(words.parent.parent["data-playtab-string"])
            key = [ measure_index, position, text, string ]
            if !text.empty? && !seen_texts[key]
              direction = words.parent.parent
              texts << {
                measure: measure_index,
                position: position,
                text: text,
                string: string,
                below: direction["placement"] == "below"
              }.compact
              seen_texts[key] = true
            end
          end
          measure.xpath("./direction[direction-type/metronome/per-minute]").each do |direction|
            position = xml_ticks(direction.at_xpath("./offset")&.text.to_i, divisions)
            next if measure_index.zero? && position.zero?

            bpm = direction.at_xpath("./direction-type/metronome/per-minute").text.to_i
            # Imports write a tempo change once per staff.
            change = { measure: measure_index, position: position, string: 0, tempo: bpm.clamp(1, 0xFFFF),
                       duration: direction["data-playtab-tempo-duration"].to_i.clamp(0, 255) }
            tempo_changes << change if bpm.positive? && !tempo_changes.include?(change)
          end
          measure.xpath("./direction[direction-type/other-direction]").each do |direction|
            raw = direction.at_xpath("./direction-type/other-direction").text.strip[/\ATEF2 mark ((?:\h\h ){3}\h\h)\z/, 1]
            next unless raw

            tef2_marks << { measure: measure_index, position: xml_ticks(direction.at_xpath("./offset")&.text.to_i, divisions),
                            string: direction["data-playtab-string"].to_i, bytes: raw.split.map(&:hex) }
          end
          measure.xpath("./direction[direction-type/other-direction]").each do |direction|
            raw = direction.at_xpath("./direction-type/other-direction").text.strip[/\ATEF mark ((?:\h\h ){7}\h\h)\z/, 1]
            string = metadata_string(direction["data-playtab-string"])
            if raw && string
              score_marks << { measure: measure_index, position: xml_ticks(direction.at_xpath("./offset")&.text.to_i, divisions), string: string, bytes: raw.split.map(&:hex) }
            end
          end
          measure.xpath("./direction[direction-type/other-direction]").each do |direction|
            combo = direction.at_xpath("./direction-type/other-direction").text.strip[/\ATEF fingering mark (\d+)\z/, 1]
            string = metadata_string(direction["data-playtab-string"])
            next unless combo && string

            fingering_marks << { measure: measure_index, position: xml_ticks(direction.at_xpath("./offset")&.text.to_i, divisions), string: string, combo: combo.to_i & 0x1F }
          end
          measure.xpath("./harmony").each do |harmony|
            name = chord_name(harmony)
            position = xml_ticks(harmony.at_xpath("./offset")&.text.to_i, divisions)
            string = metadata_string(harmony["data-playtab-string"])
            strings = chord_strings(harmony["data-playtab-strings"])
            first_fret = metadata_first_fret(harmony["data-playtab-first-fret"])
            key = [ measure_index, position, name, string, strings, first_fret ]
            if !name.empty? && !seen_chords[key]
              chords << {
                measure: measure_index,
                position: position,
                name: name,
                string: string,
                strings: strings,
                first_fret: first_fret
              }.compact
              seen_chords[key] = true
            end
          end
        end
        notes, lost_graces = read_part_notes(measure_nodes, target_staff, voice_order, strings: part_strings, banjo5: part_strings == 5 ? instrument[:banjo5] & 0x0F : nil)
        exported = parts.reject { |candidate| candidate.equal?(part) }.filter_map do |other|
          read = read_other_part(xml, other, measure_nodes.length, percussion: drum.call(other))
          [ other, read ] if read
        end
        other_parts = exported.map(&:last)
        # Without TablEdit's own order (kept from an import until parts are
        # moved), instruments follow the order of the parts.
        positions = [ part, *exported.map(&:first) ].map { |node| parts.index(node) }
        document_order = positions.map { |position| positions.sort.index(position) }

        raise Invalid, "Imported MusicXML contains no tablature notes." if notes.empty?
        left_out = parts.length - 1 - other_parts.length
        warnings << "#{left_out} other #{left_out == 1 ? 'part is' : 'parts are'} not tablature with the banjo part's measures and #{left_out == 1 ? 'is' : 'are'} not exported." if left_out.positive?
        raise Invalid, "The main tablature part has no tuning." if tuning.nil? && part_strings != 5
        tuning ||= FullMusicxmlBuilder::DEFAULT_TUNING
        tempo ||= 120
        warnings.concat(loss_warnings(xml, target_staff, notes, measures))
        warnings << "Some grace notes are not represented: TablEdit keeps one grace note before a note on the same string." if lost_graces.positive?
        reading_list = ReadingList.sequences(ReadingList.playback_order(reading_bars(measure_nodes)))
        # TablEdit's own playing order, kept from an import while the
        # score's repeat signs still give the order they gave then.
        kept = xml.at_xpath("//miscellaneous-field[@name='playtab-tef-reading-list']")&.text
        shown = xml.at_xpath("//miscellaneous-field[@name='playtab-tef-reading-shown']")&.text
        counted = xml.at_xpath("//miscellaneous-field[@name='playtab-tef-reading-measures']")&.text
        repeats_kept = !kept.nil? && shown.to_s == ReadingList.format(reading_list) && counted.to_i == measure_nodes.length
        reading_list = ReadingList.parse(kept) if repeats_kept
        if reading_list.length > ReadingList::MAX_SEQUENCES
          warnings << "The playing order needs more than #{ReadingList::MAX_SEQUENCES} reading-list ranges; the TEF plays in written order."
          reading_list = []
        end

        new(
          title: document["title"].to_s,
          tempo: tempo.clamp(30, 240),
          # TablEdit stores the tuning as it sounds with the capo on.
          tuning: tuning.map { |pitch| pitch + capo },
          measures: measures,
          notes: notes.each_with_index { |note, index| note[:index] = index },
          texts: texts,
          chords: chords,
          lyrics: xml.at_xpath("//miscellaneous-field[@name='playtab-lyrics']")&.text,
          aligned_lyrics: xml.at_xpath("//miscellaneous-field[@name='playtab-tef-aligned-lyrics']")&.text,
          title_information: read_title_information(xml),
          warnings: warnings.uniq,
          instrument: instrument,
          reading_list: reading_list,
          tef2_marks: tef2_marks,
          repeats_kept: repeats_kept ? true : false,
          keys: keys,
          fingering_marks: fingering_marks,
          score_marks: score_marks,
          tempo_changes: tempo_changes,
          other_parts: other_parts,
          instrument_order: xml.at_xpath("//miscellaneous-field[@name='playtab-tef-instrument-order']")&.text.to_s.split(",").map(&:to_i).presence || document_order
        )
      end

      # A part's tablature notes, in TEF's timeline: positions, frets (a
      # banjo's 5th string from its own nut), grace notes on the note they
      # lead into, and TablEdit's two voices.
      def self.read_part_notes(measure_nodes, target_staff, voice_order, strings:, banjo5: nil)
        notes = []
        lost_graces = 0
        divisions = 1
        measure_nodes.each_with_index do |measure, measure_index|
          divisions = measure.at_xpath("./attributes/divisions")&.text.to_i.positive? ? measure.at_xpath("./attributes/divisions").text.to_i : divisions
          cursor = 0
          previous_note_position = nil
          # TablEdit stores a grace note on the note it leads into, on the
          # same string, so each grace waits for that note.
          pending_graces = {}
          measure.element_children.each do |element|
            case element.name
            when "backup"
              cursor = [ cursor - xml_ticks(element.at_xpath("./duration")&.text.to_i, divisions), 0 ].max
              previous_note_position = nil
              lost_graces += pending_graces.length
              pending_graces.clear
            when "forward"
              cursor += xml_ticks(element.at_xpath("./duration")&.text.to_i, divisions)
            when "note"
              staff = element.at_xpath("./staff")&.text
              selected = target_staff ? staff == target_staff : element.at_xpath("./notations/technical/string")
              duration = xml_ticks(element.at_xpath("./duration")&.text.to_i, divisions)
              if selected && element.at_xpath("./rest")
                cursor += duration
                previous_note_position = nil
              elsif selected
                technical = element.at_xpath("./notations/technical")
                string = technical&.at_xpath("./string")&.text.to_i
                fret = technical&.at_xpath("./fret")&.text.to_i
                fret = tef_fifth_string_fret(fret, banjo5, below_capo: metadata_value(technical, "below fifth capo")) if string == 5 && banjo5
                if string.between?(1, strings) && fret >= 0 && element.at_xpath("./grace")
                  # An after-grace (it steals time from the note before it)
                  # has no TablEdit equivalent.
                  if element.at_xpath("./grace[@steal-time-previous]") || pending_graces.key?(string) || fret > 0x1F
                    lost_graces += 1
                  else
                    pending_graces[string] = { grace_fret: fret, grace_effect: metadata_value(technical, "grace effect").to_i & 0x07 }
                  end
                elsif string.between?(1, strings) && fret >= 0
                  chord_note = element.at_xpath("./chord")
                  position = chord_note && previous_note_position ? previous_note_position : cursor
                  note = note_from_xml(element, measure_index, position, duration, string, fret)
                  note[:voice] = voice_order.index(element.at_xpath("./voice")&.text || "1") == 1 ? 2 : 1
                  # A note moved to another voice to join a hammer-on or pull-off.
                  note[:voice] = metadata_value(element.at_xpath("./notations/technical"), "voice") || note[:voice]
                  (grace = pending_graces.delete(string)) ? note.merge!(grace, grace: true) : note[:grace] = false
                  notes << note
                  cursor += duration unless chord_note
                  previous_note_position = position
                end
              end
            end
          end
          lost_graces += pending_graces.length
        end
        [ notes, lost_graces ]
      end

      # Another instrument's part, when it is tablature with the banjo's
      # measures: its strings, tuning, capo, sound and notes.
      def self.read_other_part(xml, part, measure_count, percussion: false)
        measure_nodes = part.xpath("./measure")
        return unless measure_nodes.length == measure_count

        strings = part.at_xpath(".//staff-details/staff-lines")&.text.to_i
        tuning = read_tuning(measure_nodes.first, strings: strings)
        return unless strings.between?(1, MAX_OTHER_STRINGS) && tuning

        target_staff = measure_nodes.any? { |measure| measure.xpath("./note[staff='2']").any? } ? "2" : nil
        tab_note = ->(note) { target_staff ? note.at_xpath("./staff")&.text == target_staff : note.at_xpath("./notations/technical/string") }
        voice_order = measure_nodes.flat_map { |measure| measure.xpath("./note").select(&tab_note) }
          .map { |note| note.at_xpath("./voice")&.text || "1" }.uniq.sort_by { |voice| [ voice.to_i, voice ] }
        capo = percussion ? 0 : measure_nodes.first.at_xpath("./attributes/staff-details/capo")&.text.to_i.clamp(0, 24)
        # A second banjo's 5th-string frets are written from its capo too.
        notes, = read_part_notes(measure_nodes, target_staff, voice_order, strings: strings, banjo5: strings == 5 && !percussion ? capo : nil)
        listed = xml.at_xpath("//score-part[@id='#{part['id']}']")
        program = listed&.at_xpath("./midi-instrument/midi-program")&.text&.to_i
        bank = listed&.at_xpath("./midi-instrument/midi-bank")&.text&.to_i
        name = listed&.at_xpath("./part-name")&.text.to_s.strip
        {
          # An unnamed TablEdit instrument is shown as "6-string instrument",
          # or "Percussion" for a drum kit.
          name: name == "#{strings}-string instrument" || (percussion && name == "Percussion") ? "" : name,
          strings: strings,
          # TablEdit plays a drum an octave below its line's tuning, and
          # stores a fretted instrument's tuning as it sounds with the capo on.
          tuning: percussion ? tuning.map { |pitch| pitch + 12 } : tuning.map { |pitch| pitch + capo },
          capo: capo,
          percussion: percussion,
          midi_voice: program.nil? ? (percussion ? 0 : 25) : (program - 1).clamp(0, 127),
          midi_bank: bank.nil? ? 0 : (bank - 1).clamp(0, 255),
          notes: notes.each_with_index { |note, index| note[:index] = index }
        }
      end

      # Repeat signs, endings and jump marks per measure, in the shape
      # ReadingList.playback_order reads.
      def self.reading_bars(measure_nodes)
        active = []
        measure_nodes.map do |measure|
          bar = ReadingList.blank_bar
          measure.xpath("./barline").each do |barline|
            repeat = barline.at_xpath("./repeat")
            bar[:forward] ||= repeat&.[]("direction") == "forward"
            bar[:backward] = [ repeat["times"].to_i, 2 ].max if repeat&.[]("direction") == "backward"
            ending = barline.at_xpath("./ending")
            active = ending["number"].to_s.split(/[,\s]+/).map(&:to_i).select(&:positive?) if ending && ending["type"] == "start"
          end
          bar[:endings] = active
          active = [] if measure.at_xpath("./barline/ending[@type='stop' or @type='discontinue']")
          sound = ->(name) { measure.at_xpath("./sound[@#{name}] | ./direction/sound[@#{name}]") != nil }
          bar[:segno] = sound.("segno") || measure.at_xpath("./direction/direction-type/segno") != nil
          bar[:coda] = sound.("coda") || measure.at_xpath("./direction/direction-type/coda") != nil
          bar[:to_coda] = sound.("tocoda")
          bar[:dacapo] = sound.("dacapo")
          bar[:dalsegno] = sound.("dalsegno")
          bar[:fine] = sound.("fine")
          bar
        end
      end

      # The score part's MIDI program and bank (one-based in MusicXML), the
      # capo, and the TablEdit clef fields kept by the importer. Imports
      # before this change wrote the zero-based banjo program 105 as-is.
      def self.read_instrument(xml, first_measure, part_id = nil)
        listed = (part_id && xml.at_xpath("//score-part[@id='#{part_id}']")) || xml.at_xpath("//score-part")
        program = listed&.at_xpath("./midi-instrument/midi-program")&.text&.to_i
        legacy = program == 105 && listed.at_xpath("./score-instrument/instrument-name")&.text == "Banjo"
        bank = listed&.at_xpath("./midi-instrument/midi-bank")&.text&.to_i
        capo = first_measure.at_xpath("./attributes/staff-details/capo")&.text&.to_i
        capo ||= first_measure.xpath("./direction/direction-type/words").filter_map { |words| words.text.strip[/\ACapo (\d+)\z/i, 1]&.to_i }.first
        field = ->(name) { xml.at_xpath("//miscellaneous-field[@name='#{name}']")&.text.to_i }
        capo = capo.to_i.clamp(0, 24)
        # A part name other than Playtab's own "Banjo" is the file's (or
        # was given in Playtab), and names the TablEdit instrument.
        name = listed&.at_xpath("./part-name")&.text.to_s.strip
        {
          name: name == "Banjo" ? "" : name,
          midi_voice: program.nil? || legacy ? 105 : (program - 1).clamp(0, 127),
          midi_bank: bank.nil? ? 0 : (bank - 1).clamp(0, 255),
          capo: capo,
          banjo5: fifth_capo_byte(xml, capo, field),
          clef: field.("playtab-tef-clef").clamp(0, 255),
          middle_c: field.("playtab-tef-middle-c").clamp(0, 255),
          output: xml.at_xpath("//miscellaneous-field[@name='playtab-tef-output']") ? field.("playtab-tef-output").clamp(0, 0xFFFF) : 0x0710
        }
      end

      # TablEdit's banjo5 byte: the 5th-string capo as "neck fret - 5" in the
      # low nibble (0 for none), which equals the main capo when the two are
      # aligned. Playtab keeps a non-aligned 5th-string capo as a neck fret
      # field; a raw imported byte keeps its high flag bits when it agrees.
      # TablEdit Title Information from the MusicXML header. A score with no
      # TablEdit comments gets them from its composer and arranger.
      def self.read_title_information(xml)
        creators = %w[composer arranger].filter_map do |type|
          name = xml.at_xpath("//identification/creator[@type='#{type}']")&.text.to_s.strip
          "#{type == 'composer' ? 'Composer' : 'Arranged by'}: #{name}" unless name.empty?
        end
        {
          subtitle: xml.at_xpath("//credit[credit-type='subtitle']/credit-words")&.text.to_s.strip,
          comment: xml.at_xpath("//miscellaneous-field[@name='playtab-tef-comment']")&.text || creators.join("\r\n"),
          copyright: xml.at_xpath("//identification/rights")&.text.to_s.strip,
          internet_link: xml.at_xpath("//identification/source")&.text.to_s.strip
        }
      end

      # TablEdit keeps 5th-string frets from that string's own nut. Playtab
      # shows them from the 5th-string capo, or at their neck fret without
      # one (7 for 2 frets above the nut). A fret TablEdit keeps below the
      # 5th-string capo is shown at its neck fret, and kept when still shown so.
      def self.tef_fifth_string_fret(fret, spike, below_capo: nil)
        return below_capo if below_capo && below_capo < spike && fret == below_capo + FullMusicxmlBuilder::FIFTH_STRING_NUT
        return fret + spike if spike.positive?

        fret > FullMusicxmlBuilder::FIFTH_STRING_NUT ? fret - FullMusicxmlBuilder::FIFTH_STRING_NUT : fret
      end

      def self.fifth_capo_byte(xml, capo, field)
        written = xml.at_xpath("//miscellaneous-field[@name='playtab-fifth-string-capo']")&.text&.strip
        fifth = if written.nil? then capo
        elsif written == "none" then 0
        else (written.to_i - 5).clamp(0, 15)
        end
        raw = xml.at_xpath("//miscellaneous-field[@name='playtab-tef-banjo5']") ? field.("playtab-tef-banjo5").clamp(0, 255) : nil
        raw && (raw & 0x0F) == fifth ? raw : fifth
      end

      def self.metadata_value(technical, name)
        technical&.xpath("./other-technical")&.each do |node|
          value = node.text.strip[/\ATEF #{name} (\d+)\z/, 1]
          return value.to_i if value
        end
        nil
      end

      def initialize(title:, tempo:, tuning:, measures:, notes:, texts:, chords:, lyrics:, warnings:, aligned_lyrics: nil, title_information: {}, instrument: {}, reading_list: [], keys: [], fingering_marks: [], score_marks: [], tempo_changes: [], other_parts: [], instrument_order: nil, tef2_marks: [], repeats_kept: false)
        @other_parts = other_parts
        @instrument_order = instrument_order
        @title = title
        @tempo = tempo
        @tuning = Array(tuning).map(&:to_i)
        @measures = measures
        @notes = notes
        @texts = texts
        @chords = chords
        @lyrics = lyrics.to_s.empty? ? nil : lyrics.to_s
        @warnings = warnings
        @instrument = DEFAULT_INSTRUMENT.merge(instrument)
        @reading_list = reading_list
        @tef2_marks = tef2_marks
        @repeats_kept = repeats_kept
        @keys = keys
        @aligned_lyrics = aligned_lyrics.to_s
        @title_information = title_information
        @fingering_marks = fingering_marks
        @score_marks = score_marks
        @tempo_changes = tempo_changes
        validate!
      end

      def validate!
        # The main part is a five-string banjo, or another tab instrument in
        # a score without one.
        raise Invalid, "A TEF export needs one tuning value per string." unless tuning.length.between?(1, MAX_OTHER_STRINGS)
        raise Invalid, "TEF export supports 1–#{MAX_MEASURES} measures." unless measures.length.between?(1, MAX_MEASURES)
        unless tuning.all? { |pitch| pitch.between?(0, 255) }
          raise Invalid, "Tuning contains a pitch outside the TEF range."
        end
        notes.each do |note|
          raise Invalid, "A note string must be between 1 and #{tuning.length}." unless note[:string].between?(0, tuning.length - 1)
          raise Invalid, "A fret is outside the selected TEF range." unless note[:fret].between?(0, 49)
          raise Invalid, "A note lies outside its measure." unless note[:measure].between?(0, measures.length - 1)
        end
      end

      def self.time_signature(measure, fallback)
        time = measure.at_xpath("./attributes/time")
        numerator = time&.at_xpath("./beats")&.text.to_i
        denominator = time&.at_xpath("./beat-type")&.text.to_i
        return fallback.dup unless numerator.positive? && denominator.positive?

        { numerator: numerator, denominator: denominator }
      end

      def self.read_tuning(measure, strings: 5)
        details = measure.at_xpath("./attributes/staff-details[@number='2']") || measure.at_xpath("./attributes/staff-details")
        return unless details

        values = details.xpath("./staff-tuning").sort_by { |node| node["line"].to_i }.map do |node|
          step = node.at_xpath("./tuning-step")&.text.to_s
          alter = node.at_xpath("./tuning-alter")&.text.to_f
          octave = node.at_xpath("./tuning-octave")&.text.to_i
          pitch = %w[C D E F G A B].index(step.upcase)
          next unless pitch

          midi = (octave + 1) * 12 + [ 0, 2, 4, 5, 7, 9, 11 ][pitch] + alter.round
          midi
        end.compact
        values.length == strings ? values.reverse : nil
      end

      def self.read_tempo(measure)
        value = measure.at_xpath("./direction/direction-type/metronome/per-minute")&.text.to_i
        value.positive? ? value : nil
      end

      def self.xml_ticks(duration, divisions)
        ((duration.to_i * TEF2_TICKS_PER_QUARTER).to_f / [ divisions, 1 ].max).round
      end

      def self.note_from_xml(element, measure, position, duration, string, fret)
        technical = element.at_xpath("./notations/technical")
        fingering = technical&.at_xpath("./fingering")&.text.to_s
        thumb = technical&.xpath("./other-technical")&.any? do |node|
          [ "TEF fingering T", "TEF fingering code 6" ].include?(node.text.strip)
        end
        right_hand = technical&.xpath("./other-technical")&.filter_map { |node| node.text.strip[/\ATEF fingering ([IMRP])\z/, 1] }&.first
        # Slides are notations; scores Playtab saved before also have them
        # among the technical marks.
        marks = element.xpath("./notations/technical/*[self::hammer-on or self::pull-off or self::slide or self::bend]").to_a + element.xpath("./notations/slide").to_a
        technique = marks.find do |node|
          node["type"] != "stop"
        end
        effect3 = metadata_value(technical, "effect3").to_i & 0x0F
        effect1 = case technique&.name
        # The importer also draws a secondary hammer-on or pull-off; the
        # note's primary effect is then read like any other.
        when "hammer-on", "pull-off" then secondary_legato?(technical) ? primary_effect(element, effect3) : { "hammer-on" => 1, "pull-off" => 2 }[technique.name]
        when "slide" then 3
        when "bend" then technique.at_xpath("./bend-alter")&.text.to_f == 0.5 ? 4 : (technical.at_xpath("./bend/release") ? 13 : 12)
        else primary_effect(element, effect3)
        end
        # A TEF2 primary effect with no rendering of its own (or with flag
        # bits) comes back as written while the note keeps its hammer-on,
        # pull-off, slide or bend (or none).
        raw_effect1 = metadata_value(technical, "effect1")
        effect1 = raw_effect1 if raw_effect1 && structural_effect(raw_effect1 & 0x3F) == structural_effect(effect1)
        # A TEF3 import writes every secondary effect as metadata, so a note
        # with a raw combination effect but no secondary one had none.
        effect2 = metadata_value(technical, "effect2") || (effect3.positive? ? 0 : secondary_effect(element, technical))
        annotation = if thumb
          6
        elsif fingering.to_i.between?(1, 4)
          { 1 => 2, 2 => 3, 3 => 4, 4 => 5 }[fingering.to_i]
        end
        # A TEF2 annotation shown like another code, placed above or not
        # shown comes back as written while its fingering is unchanged.
        raw_annotation = metadata_value(technical, "annotation") || metadata_value(technical, "fingering code")
        if raw_annotation
          shown = raw_annotation == 6 ? "T" : FullMusicxmlBuilder::FINGERING_ANNOTATIONS[raw_annotation] || FullMusicxmlBuilder.placed_fingering(raw_annotation)
          annotation = raw_annotation if shown.to_s == (thumb ? "T" : fingering)
        end
        # A TEF2 chord member's own duration code, while the note keeps the
        # length it was written at.
        raw_duration = technical&.xpath("./other-technical")&.filter_map { |node| node.text.strip.match(/\ATEF duration code (\d+) of (\d+)\z/) }&.first
        {
          measure: measure,
          position: position,
          # A note Playtab wrote short so it would not overlap the next one.
          duration: [ metadata_value(technical, "held") || duration, 1 ].max,
          string: string - 1,
          fret: fret,
          effect1: effect1,
          effect2: effect2 & 0x0F,
          effect3: effect3,
          dynamic: (metadata_value(technical, "dynamic") || DEFAULT_DYNAMIC) & 0x07,
          # A pick stroke set in the editor is an up-bow or down-bow, which TablEdit keeps as stroke 3 or 4.
          stroke: (metadata_value(technical, "stroke") || pick_stroke(technical)).to_i & 0x07,
          notation_fingering_placement: metadata_value(technical, "fingering placement"),
          effect_setting: metadata_value(technical, "effect setting").to_i & 0xFF,
          annotation: annotation,
          fingering: thumb ? "T" : fingering.to_i.between?(1, 4) ? fingering.to_i : nil,
          # Left-hand fingers 1-4, or 0 for the thumb (a circled T).
          left_finger: %w[T t 0].include?(fingering) ? 0 : (fingering.to_i if fingering.to_i.between?(1, 4)),
          right_hand: thumb ? "T" : right_hand,
          tie: element.xpath("./notations/tied[@type='start' or @type='continue']").any?,
          tied_from_previous: technical&.xpath("./other-technical")&.any? { |node| node.text.strip == "TEF tied from previous" },
          tuplet: element.at_xpath("./time-modification") != nil,
          duration_code: (raw_duration[1].to_i if raw_duration && raw_duration[2].to_i == (metadata_value(technical, "held") || duration))
        }
      end

      def self.pick_stroke(technical)
        return 3 if technical&.at_xpath("./up-bow")
        4 if technical&.at_xpath("./down-bow")
      end

      # The effects the notation shows as a connection or bend.
      def self.structural_effect(value)
        [ 1, 2, 3, 4, 12, 13 ].include?(value) ? value : 0
      end

      # TablEdit primary effects other than the editable hammer-on,
      # pull-off, slide and bend, read from how the importer renders them.
      # A rendering the note's secondary effect already accounts for is not
      # also a primary effect.
      def self.primary_effect(element, effect3)
        technical = element.at_xpath("./notations/technical")
        labels = technical ? technical.xpath("./other-technical").map { |node| node.text.strip } : []
        if (legato = labels.find { |label| label.match?(/\ATEF legato [12]\z/) }) then legato[-1].to_i
        elsif labels.include?("TEF slide") then 3
        elsif labels.include?("TEF brush") then 5
        elsif labels.include?("TEF muted") then 8
        # A harmonic both effects mark is drawn once for each.
        elsif technical && technical.xpath("./harmonic/natural").length > (effect3 == 6 ? 1 : 0) then 6
        elsif technical && technical.xpath("./harmonic/artificial").length > (effect3 == 7 ? 1 : 0) then 7
        elsif technical&.at_xpath("./tap") then 9
        elsif element.at_xpath("./notations/ornaments/wavy-line") then 10
        elsif element.at_xpath("./notations/ornaments/tremolo") then 11
        elsif element.at_xpath("./notations/arpeggiate") && ![ 3, 5 ].include?(effect3) && metadata_value(technical, "effect2") != 3 then 14
        elsif element.at_xpath("./notehead")&.text == "x" && effect3 != 10 then 15
        else 0
        end
      end

      # A hammer-on or pull-off TablEdit stored as a TEF3 secondary effect
      # (effect3, or effect2's high nibble).
      def self.secondary_legato?(technical)
        [ metadata_value(technical, "effect3").to_i, metadata_value(technical, "effect2").to_i >> 4 ].any? { |value| [ 1, 2 ].include?(value) }
      end

      # The secondary effect of MusicXML that did not come from a TEF3
      # import, which carries the exact value as metadata instead.
      def self.secondary_effect(element, technical)
        labels = technical ? technical.xpath("./other-technical").map { |node| node.text.strip } : []
        if element.at_xpath("./notations/articulations/staccato") then 7
        elsif element.at_xpath("./notehead[@parentheses='yes']") then 4
        elsif labels.include?("TEF let ring") then 1
        elsif labels.include?("TEF slap") then 2
        elsif labels.include?("TEF fade in") then 8
        elsif labels.include?("TEF fade out") then 9
        else 0
        end
      end

      def self.chord_name(harmony)
        root = harmony.at_xpath("./root/root-step")&.text.to_s
        alter = harmony.at_xpath("./root/root-alter")&.text.to_f
        accidental = alter == 1 ? "#" : alter == -1 ? "b" : ""
        kind_node = harmony.at_xpath("./kind")
        display_kind = kind_node&.[]("text").to_s
        kind = display_kind.empty? ? kind_node&.text.to_s.strip : display_kind
        suffix = display_kind.empty? && %w[major maj].include?(kind.downcase) ? "" : kind
        root.empty? ? "" : "#{root}#{accidental}#{suffix}"
      end

      def self.metadata_string(value)
        return if value.nil?

        parsed = value.to_i
        parsed if parsed.between?(0, 4)
      end

      def self.chord_strings(value)
        strings = value.to_s.split(",").map(&:to_i)
        strings if strings.length == 5 && strings.all? { |fret| fret.between?(-1, 49) }
      end

      def self.metadata_first_fret(value)
        return if value.nil?

        parsed = value.to_i
        parsed if parsed.positive?
      end

      def self.loss_warnings(xml, target_staff, notes, measures)
        warnings = []
        warnings << "Timed lyrics are not represented in TEF export; the standalone lyric section is preserved only where the selected TEF version supports it." if xml.xpath("//note/lyric").any?
        warnings << "Album and instructions are not represented in TEF export." if xml.xpath("//miscellaneous-field[@name='playtab-gp-album' or @name='playtab-gp-instructions']").any?
        directional_slide_ins = xml.xpath("//notations/technical/other-technical").select { |node| [ "TEF slide /", "TEF slide \\" ].include?(node.text.strip) }
        warnings << "TEF export does not preserve the direction of slide-ins from above or below." if directional_slide_ins.any?
        unsupported_technical = xml.xpath("//notations/articulations/*[not(self::staccato)] | //notations/ornaments/*[not(self::wavy-line or self::tremolo)]").to_a
        unsupported_technical.concat(xml.xpath("//notations/technical/other-technical").reject { |node| directional_slide_ins.include?(node) || node.text.strip.match?(CONSUMED_METADATA) })
        warnings << "Some MusicXML techniques are not represented in the selected TEF export." if unsupported_technical.any?
        # What the editor's Notation menu writes and TablEdit has no place for.
        notation_only = xml.xpath("//notations/slur | //notations/glissando | //notations/dynamics | //direction/direction-type/dynamics | " \
                                  "//direction/direction-type/wedge | //direction/direction-type/octave-shift | //note/stem[. = 'up' or . = 'down'] | //clef[@data-playtab-clef]")
        warnings << "TEF export leaves out dynamics, hairpins, slurs, glissandi, octave lines, stem directions and clef changes, which TablEdit does not keep." if notation_only.any?
        warnings << "MusicXML contains rests; TEF export keeps note positions but not the rests." if xml.xpath("//rest").any?
        tab_voices = target_staff ? "./note[staff='#{target_staff}']/voice" : "./note/voice"
        if xml.xpath("//part[1]/measure").any? { |measure| measure.xpath(tab_voices).map(&:text).uniq.length > 2 }
          warnings << "TEF export keeps two voices per measure; later voices join the first."
        end
        warnings << "Some note timings were rounded to TEF position units." if notes.any? { |note| (note[:position] % 4).positive? || (note[:duration] % 4).positive? }
        warnings << "The source contains changing time signatures." if measures.uniq.length > 1
        warnings
      end
    end

    module Binary
      module_function

      def u16(bytes, offset, value)
        bytes[offset, 2] = [ value & 0xFF, (value >> 8) & 0xFF ]
      end

      def u32(bytes, offset, value)
        bytes[offset, 4] = [ value & 0xFF, (value >> 8) & 0xFF, (value >> 16) & 0xFF, (value >> 24) & 0xFF ]
      end

      # A fixed-length text field; an unterminated one may use every byte.
      def text(value, length, terminated: true)
        room = terminated ? length - 1 : length
        bytes = Array.new(length, 0)
        encoded = clipped(value, room)
        bytes[0, encoded.length] = encoded
        bytes
      end

      # UTF-8 bytes of a text, cut to a whole character within a limit.
      def clipped(value, limit)
        value.to_s.encode(Encoding::UTF_8).each_char.each_with_object([]) do |char, bytes|
          break bytes if bytes.length + char.bytesize > limit
          bytes.concat(char.bytes)
        end
      end

      def info(title)
        bytes = Array.new(200, 0)
        encoded = title.to_s.encode(Encoding::UTF_8).bytes.first(198)
        bytes[0, encoded.length] = encoded
        bytes[encoded.length] = 0
        bytes
      end

      def duration_code(ticks, table)
        table.min_by { |code, value| (value - ticks.to_i).abs }.first
      end
    end

    class LegacyWriter
      DURATION_CODES = (0..31).to_h { |code| [ code, FullParser.duration_ticks(code) ] }.freeze
      MAX_TEXT_BYTES = 253
      MAX_TEXTS = 255
      FOOTER_SIZE = 480
      DEFAULT_FOOTER_LAYOUT = "001111111000=0J1:@899<>700000024U00/0000\0" \
        "00000001<D1.1101110::=I><0000000000000000000000\0" \
        "0000000Page &p / &n"
      DEFAULT_FOOTER_FIRST_HEADER = "&c&2&t &c&6&s &r&3&m "
      DEFAULT_FOOTER_OTHER_HEADER = "&r&3&t - &3&s "
      # These fields are not consumed by the TuxGuitar-compatible reader, but
      # they are part of the legacy TEF2 header expected by TEF View. They
      # describe the 4/4 layout and the single-track export produced here.
      LEGACY_LAYOUT_MARKER = 3
      LEGACY_POSITION_UNIT = 480
      LEGACY_TRACK_MARKER = 2
      LEGACY_HEADER_FLAGS = 1
      LEGACY_HEADER_WIDTH = 632
      LEGACY_HEADER_STYLE = 163

      def self.build(model)
        # Every part is a TEF2 track, in the order TEF3 lists them; their
        # strings are numbered one after another.
        layout = TableditWriter.instrument_layout(model)
        strings = layout.sum { |entry| entry[:strings] }
        raise Invalid, "TEF2 holds at most #{FullParser::MAX_STRINGS} strings across its parts." if strings > FullParser::MAX_STRINGS
        layout.each do |entry|
          raise Invalid, "TEF2 cannot represent frets above 24." if entry[:notes].any? { |note| note[:fret] > 24 }
        end

        # One meter for the file, which every measure fits within.
        meter = grid_meter(model)
        units = measure_units(meter)
        offsets = model.measures.map { |signature| units - measure_units(signature) }
        unless offsets.all? { |offset| offset >= 0 && (offset % 4).zero? } && [ 1, 2, 4, 8, 16, 32 ].include?(meter[:denominator])
          raise Invalid, "TEF2 cannot hold these time signatures."
        end
        components = components_for(model, layout, Grid.new(strings, units, offsets))
        bytes = Array.new(FullParser::HEADER_SIZE + components.length * FullParser::COMPONENT_SIZE, 0)
        bytes[0, 200] = Binary.info(model.title)
        Binary.u16(bytes, 200, model.measures.length)
        bytes[202] = meter[:numerator]
        bytes[204] = meter[:denominator]
        bytes[205] = LEGACY_LAYOUT_MARKER
        Binary.u16(bytes, 220, model.tempo.clamp(30, 240))
        Binary.u16(bytes, 226, LEGACY_POSITION_UNIT)
        Binary.u16(bytes, 230, LEGACY_TRACK_MARKER)
        bytes[239] = LEGACY_HEADER_FLAGS
        Binary.u16(bytes, 256, components.length)
        Binary.u16(bytes, 246, LEGACY_HEADER_WIDTH)
        bytes[249] = LEGACY_HEADER_STYLE
        bytes[222] = model.reading_list.length if repeat_table?(model.reading_list)
        bytes[228] = text_table(model).length
        bytes[236] = chord_table(model).length
        bytes[238] = model.lyrics ? 1 : 0
        bytes[240] = strings
        bytes[241] = layout.length - 1
        offset = FullParser::HEADER_SIZE
        components.each do |component|
          bytes[offset, 6] = component
          offset += 6
        end
        tail = tail_for(model, layout)
        bytes.concat(tail)
        bytes.pack("C*")
      end

      # TEF2's component grid: every measure holds every string of every
      # part, each as long as the file's meter; a shorter measure has its
      # notes at the end, after an offset (in position units).
      Grid = Struct.new(:strings, :units, :offsets) do
        def offset(measure) = offsets[measure].to_i
      end

      def self.components_for(model, layout = TableditWriter.instrument_layout(model), grid = Grid.new(5, 256, []))
        grid = Grid.new(grid, 256, []) if grid.is_a?(Integer)
        entries = []
        occupied = {}

        # A measure shorter than (or written differently from) the file's
        # meter states its own at its start.
        meter = grid_meter(model)
        model.measures.each_with_index do |signature, measure|
          next if signature == meter

          position = measure * grid.strings * grid.units
          entries << [ position, time_signature_component(signature, meter, position) ]
          occupied[position] = true
        end
        notes = layout.flat_map { |entry| entry[:notes].map { |note| note.merge(string: note[:string] + entry[:first_string]) } }
        notes.reverse_each do |note|
          position = candidate_position(note, grid)
          next if occupied[position]

          entries << [ position, note_component(note, grid) ]
          occupied[position] = true
        end
        # Texts and chords sit on the main part's strings.
        main = layout.find { |entry| entry[:banjo] } || { first_string: 0, strings: 5 }
        lines = (main[:first_string]...(main[:first_string] + main[:strings])).to_a
        # Components name a text by its place in the table of distinct texts.
        table = text_table(model)
        texts = model.texts.select { |text| table.include?(text_key(text)) }
        add_marker_entries(entries, occupied, texts, lines, grid) { |item, _index| text_component(item, table.index(text_key(item)), grid) }
        chord_records = chord_table(model)
        chords = model.chords.select { |chord| chord_records.include?(chord_record(chord)) }
        add_marker_entries(entries, occupied, chords, lines, grid) { |item, _index| chord_component(item, chord_records.index(chord_record(item)), grid) }
        # A TEF2 file's own marks go back where they were; its repeat signs
        # only while the score's repeats are as imported.
        model.tef2_marks.each do |mark|
          next if mark[:bytes].first == FullParser::TYPE_ENDING_ALT && !model.repeats_kept
          next if mark[:measure].to_i >= model.measures.length

          # A note in its place moves it to another string at that moment.
          wanted = mark[:string].to_i.clamp(0, grid.strings - 1)
          placed = ([ wanted ] + (0...grid.strings).to_a).uniq.lazy.map { |string| mark.merge(string: string) }
            .find { |candidate| !occupied[candidate_position(candidate, grid)] }
          next unless placed

          position = candidate_position(placed, grid)
          b0, b1 = logical_position(placed, grid)
          entries << [ position, [ b0, b1, *mark[:bytes] ] ]
          occupied[position] = true
        end
        # TablEdit puts tempo changes on any string, several at one moment.
        add_marker_entries(entries, occupied, model.tempo_changes, lines + (0...grid.strings).to_a, grid) { |item, _index| tempo_component(item, grid) }
        entries.sort_by(&:first).map { |_position, component| component }
      end

      # The file's meter: that of its longest measures (the most common
      # among them), which every other measure fits within.
      def self.grid_meter(model)
        length = ->(signature) { Rational(signature[:numerator], signature[:denominator]) }
        longest = model.measures.map { |signature| length.(signature) }.max
        # Model validation guarantees at least one measure, hence a longest
        # meter and a non-empty tally.
        model.measures.select { |signature| length.(signature) == longest }.tally.max_by { |_, count| count }.first
      end

      # Position units (64 per quarter note) of a measure in a meter.
      def self.measure_units(signature)
        256 * signature[:numerator] / signature[:denominator]
      end

      # TablEdit's time signature component: the denominator in the top
      # bits, then how much shorter than the file's meter the measure is, in
      # fours of position units.
      def self.time_signature_component(signature, meter, position)
        b0, b1 = position & 0xFF, (position / 256) & 0xFF
        denominator_bits = signature[:denominator].bit_length
        shortening = (measure_units(meter) - measure_units(signature)) / 4
        [ b0, b1, FullParser::TYPE_TIME_SIG_CHANGE | (denominator_bits << 5), shortening, 0, 0 ]
      end

      def self.add_marker_entries(entries, occupied, items, lines = (0..4).to_a, grid = Grid.new(5, 256, []))
        seen = {}
        items.each_with_index do |item, index|
          key = [ item[:measure].to_i, item[:position].to_i, item[:text] || item[:name] || item[:tempo] ]
          next if seen[key]

          positioned, position = available_marker_position(item, occupied, lines, grid)
          next unless positioned

          entries << [ position, yield(positioned, index) ]
          occupied[position] = true
          seen[key] = true
        end
      end

      def self.available_marker_position(item, occupied, lines = (0..4).to_a, grid = Grid.new(5, 256, []))
        measure = item[:measure].to_i
        base_units = item[:position].to_i / 4
        room = grid.units - grid.offset(measure)
        lines = lines.uniq
        preferred = lines[item[:string].to_i.clamp(0, lines.length - 1)]
        units = (base_units...room).to_a + (0...[ base_units, room ].min).to_a
        units.each do |position_units|
          ([ preferred ] + lines).uniq.each do |string|
            position = (measure * grid.strings * grid.units) + (string * grid.units) + grid.offset(measure) + position_units
            next if occupied[position]

            return [ item.merge(string: string, position: position_units * 4), position ]
          end
        end
        [ nil, nil ]
      end

      # Components are laid out measure by measure, each measure holding
      # every string of every part.
      def self.candidate_position(item, grid = Grid.new(5, 256, []))
        measure = item[:measure].to_i
        string = item[:string].to_i
        position = item[:position].to_i
        measure * grid.strings * grid.units + string * grid.units + grid.offset(measure) + (position / 4)
      end

      def self.logical_position(item, grid = Grid.new(5, 256, []))
        candidate = candidate_position(item, grid)
        [ candidate & 0xFF, (candidate / 256) & 0xFF ]
      end

      def self.note_component(note, grid = Grid.new(5, 256, []))
        b0, b1 = logical_position(note, grid)
        fret = note[:fret] + 1
        annotation = note[:annotation]
        # The fret byte's flag says what the last byte holds: an annotation,
        # a grace note (its effect and fret), or the secondary effects.
        # An annotation leaves no room for a grace note.
        last, flag = if annotation then [ annotation, 0x20 ]
        elsif note[:grace] then [ ((note[:grace_effect].to_i & 0x07) << 5) | (note[:grace_fret].to_i & 0x1F), 0x40 ]
        elsif note[:effect2].to_i.positive? || note[:effect3].to_i.positive? then [ (note[:effect2].to_i & 0x0F) | ((note[:effect3].to_i & 0x0F) << 4), 0x80 ]
        else [ 0, 0 ]
        end
        # Byte 3: the duration code (a chord member's own, or a tuplet one
        # for a note in a tuplet) and the dynamic in its top bits.
        code = note[:duration_code] || FullParser.duration_code_for(note[:duration], tuplet: note[:tuplet] ? true : false)
        b3 = (code & 0x1F) | ((note.fetch(:dynamic, DEFAULT_DYNAMIC).to_i & 0x07) << 5)
        [ b0, b1, fret | flag, b3, note[:effect1].to_i & 0xFF, last ]
      end

      # Byte 4 holds TablEdit's text style (3 in every corpus file) and,
      # in bit 5, the anchor below the tablature.
      def self.text_component(text, index, grid = Grid.new(5, 256, []))
        b0, b1 = logical_position(text, grid)
        [ b0, b1, FullParser::TYPE_TEXT, index, text[:below] ? 0x23 : 0x03, 0 ]
      end

      # A tempo change: type 254 and the tempo in bytes 3 and 4.
      def self.tempo_component(change, grid = Grid.new(5, 256, []))
        b0, b1 = logical_position(change, grid)
        tempo = change[:tempo].to_i.clamp(1, 0xFFFF)
        [ b0, b1, FullParser::TYPE_TEMPO_CHANGE, tempo & 0xFF, tempo >> 8, 0 ]
      end

      def self.chord_component(chord, index, grid = Grid.new(5, 256, []))
        b0, b1 = logical_position(chord, grid)
        [ b0, b1, FullParser::TYPE_CHORD, index, 0, 0 ]
      end

      # TEF2 counts its texts in one byte: each distinct text once.
      def self.text_key(text)
        Binary.clipped(text[:text], MAX_TEXT_BYTES)
      end

      def self.chord_record(chord)
        record = Array.new(32, 0xFF)
        record[0, 5] = Exporter.chord_values(chord)
        record[14, 16] = Binary.text(chord[:name], 16)
        record
      end

      def self.chord_table(model)
        model.chords.map { |chord| chord_record(chord) }.uniq.first(MAX_TEXTS)
      end

      def self.text_table(model)
        model.texts.map { |text| text_key(text) }.uniq.first(MAX_TEXTS)
      end

      # TEF2 keeps its playing order as a table of one-byte measure pairs.
      def self.repeat_table?(reading_list)
        reading_list.any? && reading_list.length <= 255 && reading_list.flatten.all? { |measure| measure.between?(1, 255) }
      end

      def self.tail_for(model, layout = TableditWriter.instrument_layout(model))
        bytes = []
        model.reading_list.each { |from, to| bytes.concat([ from, to ]) } if repeat_table?(model.reading_list)
        # A TEF2 text's length is one byte (the text and a leading 0).
        text_table(model).each do |encoded|
          bytes.concat([ encoded.length + 1, 0, *encoded, 0 ])
        end
        chord_table(model).each { |record| bytes.concat(record) }
        if model.lyrics
          encoded = model.lyrics.encode(Encoding::UTF_8).bytes
          length = encoded.length + 1
          bytes.concat([ length & 0xFF, (length >> 8) & 0xFF, *encoded, 0 ])
        end
        bytes + layout.flat_map { |entry| track_record(model, entry) } + footer
      end

      # A 50-byte track record as TablEdit writes it: strings and the first
      # one's number, 99, 98 for a drum kit, the MIDI program, capo, display
      # flags, open strings (96 − pitch) and name.
      def self.track_record(model, entry)
        instrument = entry[:banjo] ? model.instrument : entry
        tuning = entry[:banjo] ? model.tuning : entry[:tuning]
        name = entry[:banjo] ? (instrument[:name].to_s.empty? ? model.title : instrument[:name]) : entry[:name].to_s
        track = Array.new(50, 0)
        track[0] = entry[:strings]
        Binary.u16(track, 2, entry[:first_string])
        track[4] = 99
        track[6] = 98 if entry[:percussion]
        track[8] = (instrument[:midi_voice] || 105).to_i.clamp(0, 127)
        track[12] = instrument[:capo].to_i.clamp(0, 24)
        track[16] = 16
        track[17] = 7
        track[19] = 8 if entry[:percussion]
        tuning.first(12).each_with_index { |pitch, index| track[20 + index] = (96 - pitch).clamp(0, 255) }
        track[32, 16] = Binary.text(name, 16, terminated: false)
        track
      end

      def self.footer
        bytes = Array.new(FOOTER_SIZE, 0)
        bytes[0, DEFAULT_FOOTER_LAYOUT.bytes.length] = DEFAULT_FOOTER_LAYOUT.bytes
        bytes[224, DEFAULT_FOOTER_FIRST_HEADER.bytes.length] = DEFAULT_FOOTER_FIRST_HEADER.bytes
        bytes[352, DEFAULT_FOOTER_OTHER_HEADER.bytes.length] = DEFAULT_FOOTER_OTHER_HEADER.bytes
        bytes
      end
    end

    class TableditWriter
      # TablEdit 3.00 files reserve the first 0x100 bytes for the fixed
      # header.  The parser can read a shorter synthetic header, but TefView
      # validates the real container layout before it opens the file.
      HEADER_SIZE = 0x100

      DURATION_CODES = {
        0 => 1024, 1 => 768, 3 => 512, 4 => 384, 6 => 256, 7 => 192,
        9 => 128, 10 => 96, 12 => 64, 13 => 48, 15 => 32, 18 => 16,
        19 => 896, 22 => 448, 25 => 224, 28 => 112, 31 => 1536, 16 => 24
      }.freeze
      TUPLET_CODES = { 512 => 2, 256 => 5, 128 => 8, 64 => 11, 32 => 14, 16 => 17 }.freeze

      def self.build(model)
        sections = []
        header = Array.new(HEADER_SIZE, 0)
        header[0, 4] = [ 0x10, 0x00, 0x01, 0x03 ]
        Binary.u16(header, 0x04, 0x00A2)
        Binary.u16(header, 0x1C, 0x0301)
        header[0x38, 4] = "debt".bytes
        Binary.u16(header, 6, model.tempo.clamp(30, 240))
        Binary.u16(header, 0xCA, 4)
        Binary.u16(header, 0xCC, 0x0A04)

        title_offset = append_section(sections, text_record(model.title))
        info = model.title_information
        subtitle_offset = append_section(sections, text_record(info[:subtitle]))
        comment_offset = append_section(sections, text_record(info[:comment]))
        lyrics_offset = append_section(sections, free_text_record(model.lyrics))
        aligned_lyrics = text_record(model.aligned_lyrics)
        text_block_offset = append_section(sections, aligned_lyrics + (model.texts.empty? ? [] : texts_section(model.texts)))
        measures_offset = append_section(sections, measures_section(model))
        instruments_offset = append_section(sections, instrument_section(model))
        texts_offset = model.texts.empty? ? 0 : text_block_offset + aligned_lyrics.length
        chords_offset = model.chords.empty? ? 0 : append_section(sections, chords_section(model.chords))
        content_offset = append_section(sections, content_section(model))
        reading_list_offset = model.reading_list.empty? ? 0 : append_section(sections, reading_list_section(model.reading_list))

        Binary.u32(header, 0x3C, content_offset)
        Binary.u32(header, 0x40, title_offset)
        Binary.u32(header, 0x44, subtitle_offset)
        Binary.u32(header, 0x48, comment_offset)
        Binary.u32(header, 0x84, append_section(sections, text_record(info[:internet_link]))) unless info[:internet_link].to_s.empty?
        Binary.u32(header, 0x8C, append_section(sections, text_record(info[:copyright]))) unless info[:copyright].to_s.empty?
        Binary.u32(header, 0x4C, lyrics_offset)
        Binary.u32(header, 0x50, text_block_offset)
        Binary.u32(header, 0x54, texts_offset)
        Binary.u32(header, 0x58, chords_offset)
        Binary.u32(header, 0x5C, measures_offset)
        Binary.u32(header, 0x60, instruments_offset)
        Binary.u32(header, 0x80, reading_list_offset)
        (header + sections.flatten).pack("C*")
      end

      def self.append_section(sections, bytes)
        offset = HEADER_SIZE + sections.sum(&:length)
        sections << bytes
        offset
      end

      def self.measures_section(model)
        # The table records are eight bytes, while the table's declared
        # structure size is twelve in files written by TablEdit.
        bytes = [ 12, 0, model.measures.length & 0xFF, model.measures.length >> 8, 0, 0, 0, 0 ]
        model.measures.each_with_index do |signature, index|
          bytes.concat([ 0, 0, model.keys[index].to_i & 0xFF, 0, signature[:denominator], signature[:numerator], 0, 0 ])
        end
        bytes
      end

      # The file's instruments in TablEdit's order: the banjo and the other
      # parts, each with its first string in TablEdit's shared numbering.
      def self.instrument_layout(model)
        entries = [ { banjo: true, strings: model.tuning.length, notes: model.notes } ] + model.other_parts.map { |part| part.merge(banjo: false) }
        order = model.instrument_order
        if order.is_a?(Array) && order.length == entries.length && order.uniq.length == order.length
          entries = entries.each_with_index.sort_by { |_, index| order[index] }.map(&:first)
        end
        first_string = 0
        entries.map do |entry|
          placed = entry.merge(first_string: first_string)
          first_string += entry[:strings]
          placed
        end
      end

      def self.instrument_section(model)
        # Laid out as in files written by TablEdit, including its default
        # output flags (0x0710 unless the import kept another value).
        layout = instrument_layout(model)
        bytes = [ 68, 0, layout.length, 0 ]
        layout.each do |entry|
          record = Array.new(68, 0)
          Binary.u16(record, 0, entry[:strings])
          Binary.u16(record, 2, entry[:first_string])
          if entry[:banjo]
            instrument = model.instrument
            record[8] = instrument[:midi_voice]
            record[9] = instrument[:midi_bank]
            record[10] = instrument[:banjo5]
            Binary.u16(record, 12, instrument[:capo])
            record[14] = instrument[:middle_c]
            record[15] = instrument[:clef]
            Binary.u16(record, 16, instrument[:output])
            model.tuning.each_with_index { |pitch, index| record[20 + index] = 96 - pitch }
            record[32, 36] = Binary.text(instrument[:name].to_s.empty? ? model.title : instrument[:name], 36)
          else
            # The top bit of the fifth byte marks a drum kit.
            record[4] = 0x80 if entry[:percussion]
            record[8] = entry[:midi_voice].to_i
            record[9] = entry[:midi_bank].to_i
            Binary.u16(record, 12, entry[:capo].to_i)
            Binary.u16(record, 16, DEFAULT_INSTRUMENT[:output])
            entry[:tuning].each_with_index { |pitch, index| record[20 + index] = 96 - pitch }
            record[32, 36] = Binary.text(entry[:name].to_s, 36)
          end
          bytes.concat(record)
        end
        bytes
      end

      # One 32-byte record per range: first and last measure (1-based), then
      # an empty name.
      def self.reading_list_section(sequences)
        bytes = [ 32, 0, sequences.length, 0 ]
        sequences.each do |from, to|
          record = Array.new(32, 0)
          Binary.u16(record, 0, from)
          Binary.u16(record, 2, to)
          bytes.concat(record)
        end
        bytes
      end

      def self.texts_section(texts)
        bytes = [ texts.length & 0xFF, (texts.length >> 8) & 0xFF ]
        texts.each { |text| bytes.concat(text_record(text[:text])) }
        bytes
      end

      def self.text_record(value)
        encoded = value.to_s.encode(Encoding::UTF_8).bytes
        [ (encoded.length + 1) & 0xFF, ((encoded.length + 1) >> 8) & 0xFF, *encoded, 0 ]
      end

      def self.free_text_record(value)
        text_record(value.to_s)
      end

      def self.chords_section(chords)
        bytes = [ 36, 0, chords.length & 0xFF, (chords.length >> 8) & 0xFF ]
        chords.each do |chord|
          record = Array.new(36, 0)
          record[0, 5] = Exporter.chord_values(chord)
          record[5, 9] = Array.new(9, 0xFF)
          record[14, 17] = Binary.text(chord[:name], 17)
          record[31] = chord[:first_fret].to_i.positive? ? chord[:first_fret].to_i.clamp(1, 255) : 1
          bytes.concat(record)
        end
        bytes
      end

      def self.content_section(model)
        measure_starts = [ 0 ]
        model.measures.each { |signature| measure_starts << measure_starts.last + signature[:numerator] * 64 / signature[:denominator] }
        layout = instrument_layout(model)
        strings = layout.sum { |entry| entry[:strings] }
        banjo = layout.find { |entry| entry[:banjo] }[:first_string]
        offset = ->(item, first = banjo) { logical_offset(item, measure_starts, strings, first) }
        # Every instrument's notes, on its own strings.
        entries = layout.flat_map do |entry|
          continued = tied_continuations(entry[:notes])
          entry[:notes].each_with_index.map { |note, index| [ offset.(note, entry[:first_string]), note_record(note, tied_from_previous: continued.include?(index)) ] }
        end
        # A text record ends with its style (3) and its anchor: 1 below the
        # tablature, 0 above.
        model.texts.each_with_index do |text, index|
          record = marker_record(0x39, index)
          record[5] = 0x03
          record[7] = text[:below] ? 1 : 0
          entries << [ offset.(text), record ]
        end
        model.chords.each_with_index { |chord, index| entries << [ offset.(chord), marker_record(0x35, index) ] }
        model.fingering_marks.each { |mark| entries << [ offset.(mark), [ 0x3E, 0, 0, 0, 0, 0, mark[:combo], 0 ] ] }
        model.score_marks.each { |mark| entries << [ offset.(mark), mark[:bytes] ] }
        # A tempo change: its BPM in bytes 2-3 and the gradual-change
        # Duration in quarter notes in byte 4 (checked against TablEdit
        # samples).
        model.tempo_changes.each { |change| entries << [ offset.(change), [ 0xFE, change[:tempo] & 0xFF, change[:tempo] >> 8, change[:duration].to_i, 0, 0, 0, 0 ] ] }
        entries.sort_by!(&:first)
        bytes = []
        first = entries.first&.first || 0
        Binary.u32(bytes, 0, first)
        entries.each_with_index do |(offset, record), index|
          bytes.concat(record)
          next_offset = entries[index + 1]&.first || 0xFFFFFFFF
          bytes.concat([ next_offset & 0xFF, (next_offset >> 8) & 0xFF, (next_offset >> 16) & 0xFF, (next_offset >> 24) & 0xFF ])
        end
        bytes
      end

      def self.logical_offset(item, measure_starts, strings = 5, first_string = 0)
        absolute_units = measure_starts.fetch(item[:measure].to_i) + (item[:position].to_i * TEF3_UNITS_PER_QUARTER / TEF2_TICKS_PER_QUARTER)
        ((absolute_units * strings + first_string + item[:string].to_i) << 3)
      end

      # Indexes of the notes a tie reaches: TablEdit marks the second note
      # of a tie, Playtab's model the first.
      def self.tied_continuations(notes)
        continued = Set.new
        notes.each_with_index.group_by { |note, _index| note[:string] }.each_value do |string_notes|
          ordered = string_notes.sort_by { |note, _index| [ note[:measure], note[:position] ] }
          continued << ordered.first.last if ordered.first.first[:tied_from_previous]
          ordered.each_cons(2) do |(previous, _), (_, index)|
            continued << index if previous[:tie] || notes[index][:tied_from_previous]
          end
        end
        continued
      end

      def self.note_record(note, tied_from_previous: false)
        marker = note[:fret] + 1
        marker |= 0x40 if note[:grace]
        duration = if note[:tuplet] && TUPLET_CODES[note[:duration].to_i]
          TUPLET_CODES[note[:duration].to_i]
        else
          Binary.duration_code(note[:duration], DURATION_CODES)
        end
        # Right hand * 6 + left hand (left hand 2-5 = fingers 1-4).
        left = note.key?(:left_finger) ? note[:left_finger] : (note[:fingering] if note[:fingering].is_a?(Integer))
        right = TableditV3Parser::RIGHT_HAND.index(note.key?(:right_hand) ? note[:right_hand] : ("T" if note[:fingering] == "T")).to_i
        # A fingering in the notation keeps its placement where the right
        # hand would be.
        right = note[:notation_fingering_placement].to_i if note[:stroke].to_i == 7
        fingering = right * 6 + (left && left.to_i.between?(0, 4) ? left.to_i + 1 : 0)
        fingering = right * 6 if fingering > 0x1F
        dynamic = tied_from_previous ? 7 : [ note.fetch(:dynamic, DEFAULT_DYNAMIC).to_i, 6 ].min
        grace = note[:grace] ? ((note[:grace_effect].to_i & 0x07) << 5) | (note[:grace_fret].to_i & 0x1F) : note[:effect_setting].to_i & 0xFF
        effects = (note[:effect2].to_i & 0x0F) | ((note[:effect3].to_i & 0x0F) << 4)
        # Byte 3 bits 4-5: 0 is the default voice, 3 the lower (second) one.
        voice = note[:voice].to_i == 2 ? 0x30 : 0
        [ marker, duration | (dynamic << 5), (note[:effect1].to_i & 0x0F) | voice, grace, effects, 0, fingering | ((note[:stroke].to_i & 0x07) << 5), 0 ]
      end

      def self.marker_record(marker, index)
        [ marker, index & 0xFF, (index >> 8) & 0xFF, 0, 0, 0, 0, 0 ]
      end
    end
  end
end
