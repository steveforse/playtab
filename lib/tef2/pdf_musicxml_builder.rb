# frozen_string_literal: true

require "nokogiri"

module Tef2
  class PdfMusicxmlBuilder
    # The neck fret at the 5th string's nut.
    FIFTH_STRING_NUT = 5
    DIVISIONS = 960
    MEASURE_TICKS = 3840
    PDF_MEASURE_TICKS = 1024
    DEFAULT_TUNING = [ 67, 50, 55, 59, 62 ].freeze
    MAX_TECHNIQUE_MEASURE_GAP = 3
    PITCHES = { "C" => 0, "D" => 2, "E" => 4, "F" => 5, "G" => 7, "A" => 9, "B" => 11 }.freeze

    def self.build(score)
      new.build(score)
    end

    def build(score)
      builder = Nokogiri::XML::Builder.new(encoding: "UTF-8") do |xml|
        xml.send("score-partwise", version: "3.1") do
          xml.identification do
            xml.miscellaneous do
              if score[:lyrics]
                xml.send("miscellaneous-field", score[:lyrics], name: "playtab-lyrics")
              end
            end
          end
          xml.work do
            xml.send("work-title", score.fetch(:title, "Imported PDF"))
          end
          write_credit(xml, "subtitle", score[:subtitle])
          write_credit(xml, "arranger", score[:arranger])
          xml.send("part-list") do
            xml.send("score-part", id: "P1") do
              xml.send("part-name", "Banjo")
              xml.send("score-instrument", id: "P1-I1") { xml.send("instrument-name", "Banjo") }
              xml.send("midi-instrument", id: "P1-I1") do
                xml.send("midi-channel", "1")
                xml.send("midi-program", "105")
              end
            end
          end

          xml.part(id: "P1") do
            write_measures(xml, score)
          end
        end
      end
      builder.to_xml
    end

    private

    def write_measures(xml, score)
      tuning = parse_tuning(score[:tuning_label].to_s)
      time_signature = score[:time_signature] || { numerator: 4, denominator: 4 }
      measure_signatures = score[:measure_signatures].to_a
      notes = score[:notes] || []
      technique_map = techniques_by_note(score, notes)
      printed_marker_map = printed_markers_by_note(score, notes)
      tie_map = ties_by_note(score, notes)
      rake_map = rakes_by_note(score, notes)
      fingering_map = fingerings_by_note(score, notes)
      strum_map = strums_by_note(score, notes)
      sections = metadata_by_measure(score[:sections] || [])
      chords = metadata_by_measure(score[:chords] || [])
      rests = metadata_by_measure(score[:rests] || [])
      chord_diagrams = (score[:chord_diagrams] || []).to_h { |diagram| [ diagram[:name].to_s, diagram ] }

      # Without a capo, a fretted 5th-string note is printed at its neck
      # fret (7 for 2 frets above the 5th string's nut).
      @fifth_string_neck = score[:capo].to_i.zero?
      previous_measure_signature = nil
      score.fetch(:measures, 0).times do |measure_index|
        measure_signature = measure_signatures[measure_index] || time_signature
        measure_ticks = xml_measure_ticks(measure_signature)
        pdf_measure_ticks = pdf_measure_ticks(measure_signature)
        xml.measure(number: (measure_index + 1).to_s) do
          if measure_index.zero?
            write_attributes(xml, measure_signature, tuning, capo: score[:capo])
            write_tempo(xml, score[:tempo]) if score[:tempo]
          elsif measure_signature != previous_measure_signature
            xml.attributes { write_time_signature(xml, measure_signature) }
          end

          write_repeat_barlines(xml, score[:repeats] || [], score[:endings] || [], measure_index)

          sections.fetch(measure_index, []).each do |section|
            write_words(xml, section[:text].to_s, section[:position].to_i, pdf_measure_ticks, measure_ticks, below: section[:below])
          end
          chords.fetch(measure_index, []).each do |chord|
            write_harmony(xml, chord[:name].to_s, chord[:position].to_i, pdf_measure_ticks, measure_ticks,
                          diagram: chord_diagrams[chord[:name].to_s])
          end

          measure_notes = notes.select { |note| note[:measure] == measure_index }
          events = measure_notes.each_with_object({}) { |note, result| (result[note[:position]] ||= []) << note }
          rest_entries = rests.fetch(measure_index, [])
          rest_positions = rest_entries.map { |rest| rest[:position].to_i }
          cursor = 0
          positions = (events.keys + rest_positions).uniq.sort
          positions.each_with_index do |position, event_index|
            target = pdf_position_to_xml(position, pdf_measure_ticks, measure_ticks)
            write_rest(xml, target - cursor) if target > cursor
            next_target = event_index + 1 < positions.length ? pdf_position_to_xml(positions[event_index + 1], pdf_measure_ticks, measure_ticks) : measure_ticks
            duration = next_target > target ? [ 120, next_target - target ].max : 120
            duration = [ duration, measure_ticks - target ].min
            if events[position]
              event_notes = events[position].sort_by { |note| note[:string] }
              grace_notes = event_notes.select { |note| note[:grace_note_fret] }
              grace_notes.each_with_index do |note, grace_index|
                write_grace_note(xml, note, tuning, chord: grace_index.positive?)
              end
              event_notes.each_with_index do |note, note_index|
                write_note(
                  xml,
                  note,
                  duration,
                  tuning,
                  note_index.positive?,
                  technique_map[note_key(note)],
                  printed_marker_map[note_key(note)],
                  fingering_map[note_key(note)],
                  rake_map[note_key(note)],
                  strum_map[note_key(note)],
                  tie_map[note_key(note)]
                )
              end
            else
              rest_entry = rest_entries.find { |rest| rest[:position].to_i == position }
              # A position without notes came from rest_positions above.
              write_rest(xml, duration, tuplet: rest_entry.fetch(:tuplet, false))
            end
            cursor = target + duration
          end
          write_rest(xml, measure_ticks - cursor) if cursor < measure_ticks
        end
        previous_measure_signature = measure_signature
      end
    end

    def write_attributes(xml, time_signature, tuning, capo: 0)
      xml.attributes do
        xml.divisions(DIVISIONS.to_s)
        write_time_signature(xml, time_signature)
        xml.clef do
          xml.sign("TAB")
          xml.line("5")
        end
        xml.send("staff-details") do
          xml.send("staff-lines", "5")
          tuning.each_with_index do |midi, index|
            xml.send("staff-tuning", line: (index + 1).to_s) do
              step, alter, octave = midi_pitch(midi)
              xml.send("tuning-step", step)
              xml.send("tuning-alter", alter.to_s) if alter != 0
              xml.send("tuning-octave", octave.to_s)
            end
          end
          xml.capo(capo.to_s) if capo.to_i.positive?
        end
      end
    end

    def write_time_signature(xml, time_signature)
      xml.time do
        xml.beats(time_signature.fetch(:numerator, 4).to_s)
        xml.send("beat-type", time_signature.fetch(:denominator, 4).to_s)
      end
    end

    def write_tempo(xml, tempo)
      xml.direction(placement: "above") do
        xml.send("direction-type") do
          xml.metronome do
            xml.send("beat-unit", "quarter")
            xml.send("per-minute", tempo.to_s)
          end
        end
      end
    end

    def write_credit(xml, type, value)
      text = value.to_s.strip
      return if text.empty?

      xml.credit(page: "1") do
        xml.send("credit-type", type)
        xml.send("credit-words", text)
      end
    end

    def write_words(xml, value, position, pdf_measure_ticks, measure_ticks, below: false)
      xml.direction(placement: below ? "below" : "above") do
        xml.send("direction-type") { xml.words(value) }
        xml.offset(pdf_position_to_xml(position, pdf_measure_ticks, measure_ticks).to_s) if position.positive?
      end
    end

    def write_harmony(xml, value, position, pdf_measure_ticks, measure_ticks, diagram: nil)
      match = value.strip.match(/\A([A-G])([#b]?)(?:\s*(.*))?\z/)
      return unless match

      harmony_attributes = {}
      if diagram && diagram[:strings].to_a.length == 5
        harmony_attributes["data-playtab-strings"] = diagram[:strings].map { |fret| fret.to_i }.join(",")
        harmony_attributes["data-playtab-first-fret"] = diagram[:first_fret].to_i if diagram[:first_fret].to_i.positive?
      end
      xml.harmony(harmony_attributes) do
        xml.root do
          xml.send("root-step", match[1])
          xml.send("root-alter", match[2] == "#" ? "1" : "-1") unless match[2].empty?
        end
        xml.kind(chord_kind(match[3]))
        xml.offset(pdf_position_to_xml(position, pdf_measure_ticks, measure_ticks).to_s) if position.positive?
      end
    end

    def write_repeat_barlines(xml, repeats, endings, measure_index)
      starts = endings.select do |ending|
        ending[:measure].to_i == measure_index && ending.fetch(:type, "start") == "start"
      end
      stops = endings.select { |ending| ending[:measure].to_i == measure_index && ending[:type] == "stop" }
      starts.each do |ending|
        stops << ending.merge(type: "stop", location: "right") if ending.fetch(:location, "left") == "left"
      end

      [ "left", "right" ].each do |location|
        location_repeats = repeats.select do |repeat|
          repeat[:measure].to_i == measure_index && repeat.fetch(:location) == location
        end
        location_endings = (starts + stops).select { |ending| ending.fetch(:location, location) == location }
        location_endings = location_endings.uniq { |ending| [ ending[:number].to_s, ending[:type].to_s, location ] }
        next if location_repeats.empty? && location_endings.empty?

        xml.barline(location: location) do
          location_endings.each do |ending|
            xml.ending(number: ending.fetch(:number).to_s, type: ending.fetch(:type))
          end
          location_repeats.each do |repeat|
            direction = { "start" => "forward", "end" => "backward" }.fetch(
              repeat.fetch(:direction).to_s, repeat.fetch(:direction).to_s
            )
            xml.repeat(direction: direction)
          end
        end
      end
    end

    def chord_kind(value)
      suffix = value.to_s.strip.downcase
      return "minor" if %w[min m minor].include?(suffix)
      return "major" if suffix.empty? || %w[maj major].include?(suffix)
      return "dominant" if suffix == "7"
      return "major-seventh" if suffix == "maj7"
      return "minor-seventh" if %w[min7 m7 minor7].include?(suffix)
      return "diminished" if suffix == "dim"
      return "diminished-seventh" if suffix == "dim7"
      return "augmented" if suffix == "aug"
      return "augmented-seventh" if suffix == "aug7"
      return "suspended-second" if suffix == "sus2"
      return "suspended-fourth" if %w[sus sus4].include?(suffix)

      "other"
    end

    def write_rest(xml, duration, tuplet: false)
      xml.note do
        xml.rest
        write_duration(xml, duration)
        write_time_modification(xml, { tuplet: tuplet })
      end
    end

    def write_note(xml, source, duration, tuning, chord, techniques, printed_markers, fingering, rake, strum, ties)
      xml.note do
        xml.chord if chord
        xml.pitch do
          open_pitch = tuning.fetch(tuning.length - source[:string] - 1)
          step, alter, octave = midi_pitch(open_pitch + sounding_fret(source[:string], source[:fret]))
          xml.step(step)
          xml.alter(alter.to_s) unless alter.zero?
          xml.octave(octave.to_s)
        end
        write_duration(xml, duration)
        write_time_modification(xml, source)
        if source[:ghost]
          xml.notehead(parentheses: "yes") { xml.text "normal" }
        elsif source[:dead]
          xml.notehead("x")
        end
        xml.notations do
          ties.to_a.each { |tie| xml.tied(type: tie[:type]) }
          techniques.to_a.select { |technique| technique[:xml_type] == "slide" }.each do |technique|
            attributes = { type: technique[:marker_type] }
            xml.slide(technique[:marker_type] == "start" ? technique[:label] : nil, **attributes)
          end
          xml.arpeggiate(direction: "down") if rake
          xml.technical do
            xml.string((source[:string] + 1).to_s)
            xml.fret(source[:fret].to_s)
            if fingering
              if fingering.match?(/\A[mt]\z/)
                xml.send("other-technical", "TEF right-hand fingering #{fingering}")
              elsif fingering.match?(/\A[A-Z]+\z/)
                fingering.each_char { |value| xml.send("other-technical", "TEF fingering #{value}") }
              elsif fingering.match?(/\A[1-4]\z/)
                xml.fingering(fingering, enclosure: "circle")
              else
                # Several values on one note (a finger and a thumb, "34", "3T")
                # are one fingering element each: the reader takes a single
                # fretting finger 1-4 or the thumb "T" per element.
                fingering.each_char do |value|
                  if value.match?(/\A[1-4T]\z/)
                    xml.fingering(value, enclosure: "circle")
                  else
                    xml.send("other-technical", "TEF fingering #{value}")
                  end
                end
              end
            end
            if source[:grace_note_technique] == "pull-off"
              xml.send("pull-off", type: "stop")
            end
            techniques.to_a.each do |technique|
              next if technique[:xml_type] == "slide"

              attributes = { type: technique[:marker_type] }
              xml.send(technique[:xml_type], technique[:marker_type] == "start" ? technique[:label] : nil, **attributes)
            end
            techniques.to_a.select { |technique| technique[:xml_type] == "slide" && technique[:marker_type] == "start" }.each do |technique|
              xml.send("other-technical", "TEF slide #{technique[:label]}")
            end
            printed_markers.to_a.each do |marker|
              # printed_markers_by_note supplies only slide-in marks and
              # already omits a slide represented by this note's grace.
              xml.send("other-technical", "TEF slide #{marker[:label]}")
            end
            # A scanned fret Tesseract could not read clearly; the preview shows
            # it in red until it is edited or confirmed.
            xml.send("other-technical", "Playtab check fret") if source[:uncertain]
            xml.send("other-technical", "TEF rake") if rake
            xml.send("other-technical", "TEF strum #{strum}") if strum
          end
        end
      end
    end

    # Frets above the 5th string's own nut, for its pitch.
    def sounding_fret(string, fret)
      string.to_i == 4 && @fifth_string_neck && fret.to_i > FIFTH_STRING_NUT ? fret.to_i - FIFTH_STRING_NUT : fret.to_i
    end

    def write_grace_note(xml, source, tuning, chord: false)
      string = source.fetch(:string).to_i
      fret = source.fetch(:grace_note_fret).to_i
      open_pitch = tuning.fetch(tuning.length - string - 1)
      step, alter, octave = midi_pitch(open_pitch + sounding_fret(string, fret))
      xml.note do
        xml.chord if chord
        xml.grace(slash: "yes")
        xml.pitch do
          xml.step(step)
          xml.alter(alter.to_s) unless alter.zero?
          xml.octave(octave.to_s)
        end
        xml.voice("1")
        xml.type("eighth")
        xml.notations do
          xml.technical do
            xml.string((string + 1).to_s)
            xml.fret(fret.to_s)
            xml.send("pull-off", "PO", type: "start") if source[:grace_note_technique] == "pull-off"
            xml.send("other-technical", "TEF slide /") if source[:grace_note_technique] == "slide-in"
          end
        end
      end
    end

    def write_duration(xml, duration)
      xml.duration(duration.to_s)
      type, dots = duration_components(duration)
      xml.type(type)
      dots.times { xml.dot }
    end

    def write_time_modification(xml, source)
      return unless source[:tuplet]

      xml.send("time-modification") do
        xml.send("actual-notes", "3")
        xml.send("normal-notes", "2")
      end
    end

    def techniques_by_note(score, notes)
      result = {}
      used_origins = {}
      (score[:techniques] || []).each do |technique|
        next unless %w[hammer-on pull-off slide bend].include?(technique[:type])

        key = [ technique[:measure], technique[:position], technique[:string] ]
        current = notes.find { |note| note_location_key(note) == key }
        next unless current

        following = notes.find do |note|
          note[:string] == current[:string] && ([ note[:measure], note[:position] ] <=> [ current[:measure], current[:position] ]) == 1
        end
        next unless following
        next if following[:measure] - current[:measure] > MAX_TECHNIQUE_MEASURE_GAP
        # A grace note on this string written before the stop would be the
        # next written note there, so the stop could not end on its target.
        next if grace_before_stop?(notes, current, following)
        next if technique[:type] == "hammer-on" && current[:fret] >= following[:fret]
        next if technique[:type] == "pull-off" && current[:fret] <= following[:fret]

        # Printed pages can carry two marks of the same kind on one note
        # (e.g. both "H" and "h" for a hammer-on); a note can only start a
        # technique of a given kind once.
        origin = [ note_key(current), technique[:type] ]
        next if used_origins[origin]
        used_origins[origin] = true

        xml_type = technique[:type]
        add_technique(result, note_key(current), xml_type: xml_type, marker_type: "start", label: technique.fetch(:label, technique[:type]))
        add_technique(result, note_key(following), xml_type: xml_type, marker_type: "stop", label: "")
      end
      result
    end

    # Whether a grace note on the start's string is written after the start
    # and no later than the stop's event.
    def grace_before_stop?(notes, current, following)
      start = [ current[:measure], current[:position] ]
      stop = [ following[:measure], following[:position] ]
      notes.any? do |note|
        next false unless note[:string] == current[:string] && note[:grace_note_fret]

        at = [ note[:measure], note[:position] ]
        (at <=> start) == 1 && (at <=> stop) != 1
      end
    end

    def printed_markers_by_note(score, notes)
      result = {}
      (score[:techniques] || []).select { |item| item[:type] == "slide-in" }.each do |item|
        note = notes.find { |candidate| note_location_key(candidate) == note_location_key(item) }
        next unless note
        next if note[:grace_note_technique] == "slide-in"

        add_technique(result, note_key(note), item.slice(:type, :label))
      end
      result
    end

    def ties_by_note(score, notes)
      result = {}
      (score[:ties] || []).each do |tie|
        note = notes.find { |candidate| note_location_key(candidate) == note_location_key(tie) }
        next unless note

        key = note_key(note)
        result[key] ||= []
        marker = { type: tie.fetch(:type) }
        result[key] << marker unless result[key].include?(marker)
      end
      # A recognizer error must not be allowed to emit both ends of a tie on
      # one MusicXML note. alphaTab treats that as a tie whose destination is
      # itself and recurses while generating playback MIDI.
      result.delete_if do |_key, markers|
        types = markers.map { |marker| marker[:type] }
        types.include?("start") && types.include?("stop")
      end
      result
    end

    def rakes_by_note(score, notes)
      result = {}
      (score[:techniques] || []).select { |item| item[:type] == "rake" }.each do |item|
        note = notes.find { |candidate| note_location_key(candidate) == note_location_key(item) }
        result[note_key(note)] = true if note
      end
      result
    end

    def strums_by_note(score, notes)
      result = {}
      (score[:strums] || []).each do |item|
        direction = item[:direction].to_s.downcase
        next unless %w[up down].include?(direction)

        note = notes.find { |candidate| note_location_key(candidate) == note_location_key(item) }
        result[note_key(note)] = direction if note
      end
      result
    end

    def fingerings_by_note(score, notes)
      values = Hash.new { |hash, key| hash[key] = [] }
      (score[:fingerings] || []).each do |item|
        note = notes.find { |candidate| note_location_key(candidate) == note_location_key(item) }
        next unless note

        value = item[:value].to_s
        values[note_key(note)] << value unless value.empty? || values[note_key(note)].include?(value)
      end
      (score[:techniques] || []).select { |item| item[:type] == "thumb" }.each do |item|
        note = notes.find { |candidate| note_location_key(candidate) == note_location_key(item) }
        next unless note

        values[note_key(note)] << "T" unless values[note_key(note)].include?("T")
      end
      values.transform_values { |items| items.join }
    end

    def add_technique(result, key, technique)
      result[key] ||= []
      result[key] << technique unless result[key].include?(technique)
    end

    def metadata_by_measure(items)
      items.each_with_object({}) { |item, result| (result[item.fetch(:measure, 0)] ||= []) << item }
    end

    def note_key(note)
      [ note[:measure], note[:position], note[:string], note[:fret], note[:dead], note[:ghost] ]
    end

    def note_location_key(note)
      [ note[:measure], note[:position], note[:string] ]
    end

    def pdf_position_to_xml(position, pdf_measure_ticks, measure_ticks)
      [ 0, [ measure_ticks, (position * measure_ticks.to_f / pdf_measure_ticks).round ].min ].max
    end

    def xml_measure_ticks(time_signature)
      (MEASURE_TICKS * time_signature.fetch(:numerator, 4).to_f / time_signature.fetch(:denominator, 4)).round
    end

    def pdf_measure_ticks(time_signature)
      (PDF_MEASURE_TICKS * time_signature.fetch(:numerator, 4).to_f / time_signature.fetch(:denominator, 4)).round
    end

    def duration_type(duration)
      duration_components(duration).first
    end

    def duration_components(duration)
      type = {
        120 => "32nd",
        240 => "16th",
        320 => "eighth",
        360 => "16th",
        480 => "eighth",
        720 => "eighth",
        960 => "quarter",
        1440 => "quarter",
        1920 => "half",
        2880 => "half",
        3840 => "whole"
      }.fetch(duration, "eighth")
      [ type, [ 360, 720, 1440, 2880 ].include?(duration) ? 1 : 0 ]
    end

    def parse_tuning(label)
      tokens = label.scan(/[A-Ga-g](?:#|b|♭)?/)
      return DEFAULT_TUNING.dup unless tokens.length == 5

      tuning = [
        pitch_from_token(tokens[0], 4),
        pitch_from_token(tokens[1], 3),
        pitch_from_token(tokens[2], 3),
        pitch_from_token(tokens[3], 3),
        pitch_from_token(tokens[4], 4)
      ]
      second_string_candidates = [ pitch_from_token(tokens[3], 3), pitch_from_token(tokens[3], 4) ]
      tuning[3] = second_string_candidates.find { |pitch| pitch > tuning[2] && pitch <= tuning[4] } ||
        second_string_candidates.min_by { |pitch| (pitch - tuning[4]).abs }
      tuning
    end

    def pitch_from_token(token, octave)
      step = token[0].upcase
      alter = token[1] == "#" ? 1 : [ "b", "♭" ].include?(token[1]) ? -1 : 0
      (octave + 1) * 12 + PITCHES.fetch(step) + alter
    end

    def midi_pitch(midi)
      names = [ [ "C", 0 ], [ "C", 1 ], [ "D", 0 ], [ "D", 1 ], [ "E", 0 ], [ "F", 0 ], [ "F", 1 ], [ "G", 0 ], [ "G", 1 ], [ "A", 0 ], [ "A", 1 ], [ "B", 0 ] ]
      step, alter = names.fetch(midi % 12)
      [ step, alter, midi / 12 - 1 ]
    end
  end
end
