# frozen_string_literal: true

# Reads a MusicXML document produced by the TEF or PDF builder into a
# canonical note list plus score-level metadata. Shared by the corpus
# comparison scripts (compare_pdf_tef_corpus.rb, evaluate_pdf_pairs.rb).

require "nokogiri"

STEP_TO_SEMITONE = { "C" => 0, "D" => 2, "E" => 4, "F" => 5, "G" => 7, "A" => 9, "B" => 11 }.freeze

# Extracts a canonical note list plus score-level metadata from a MusicXML
# document produced by either the TEF or the PDF builder. TEF output has
# duplicated notation + TAB staves; the TAB staff (2) is preferred when
# present so both documents are compared on string/fret content.
class MusicXmlReader
  Result = Struct.new(:measures, :per_measures, :notes, :content_notes, :tuning, :time_signatures,
                      :chords, :sections, :lyrics, :techniques, :warnings, keyword_init: true)

  def self.read(xml)
    new(Nokogiri::XML(xml)).read
  end

  def initialize(doc)
    @doc = doc
  end

  def read
    part = @doc.xpath("//part").first
    raise "no <part> found" unless part

    all_notes = collect_notes(part)
    tab_notes = all_notes.select { |note| note[:staff] == "2" }
    notes = (tab_notes.empty? ? all_notes : tab_notes).reject { |note| note[:rest] }
    # Content notes keep chord members so per-measure multiset comparison sees
    # every printed digit, including parenthesized (ghost) and dead (x) ones.
    content_notes = notes.map do |note|
      note.merge(key: [ note[:string], note[:fret], note[:ghost], note[:dead] ])
    end
    compute_positions(notes)

    Result.new(
      measures: @doc.xpath("//part/measure").map { |m| m["number"] },
      per_measures: @doc.xpath("//part/measure").map do |m|
        [ m["number"], m.xpath("./note[not(rest)][not(chord)][string|notations/technical/string]").size ]
      end,
      notes: notes,
      content_notes: content_notes,
      tuning: tuning,
      time_signatures: time_signatures,
      chords: chords,
      sections: sections,
      lyrics: lyrics,
      techniques: techniques,
      warnings: nil
    )
  end

  private

  def collect_notes(part)
    notes = []
    current_staff = "1"
    part.xpath("./measure").each do |measure|
      measure.xpath("./note").each do |note|
        staff_el = note.at_css("staff")
        current_staff = staff_el&.text if staff_el

        notes << {
          measure: measure["number"],
          staff: current_staff,
          chord: !note.at_css("chord").nil?,
          rest: !note.at_css("rest").nil?,
          ghost: note.at_css("notehead")&.attribute("parentheses") == "yes",
          dead: note.at_css("notehead")&.text == "x",
          string: note.xpath("string|notations/technical/string").first&.text,
          fret: note.xpath("fret|notations/technical/fret").first&.text,
          pitch: pitch_midi(note),
          ticks: note.at_css("duration")&.text&.to_i,
          type: note.at_css("type")&.text
        }
      end
    end
    notes
  end

  # Cumulative tick offset within each measure, in document order.
  def compute_positions(notes)
    notes.group_by { |n| n[:measure] }.each_value do |list|
      offset = 0
      list.each do |note|
        note[:position] = offset
        offset += note[:ticks].to_i
      end
    end
  end

  def pitch_midi(note)
    pitch = note.at_css("pitch")
    return nil unless pitch

    pitch_midi(pitch)
  end

  def pitch_midi(pitch)
    step = pitch.at_css("step")&.text
    octave = pitch.at_css("octave")&.text&.to_i
    return nil if step.nil? || octave.nil? || STEP_TO_SEMITONE.key?(step) == false

    STEP_TO_SEMITONE.fetch(step) + (octave + 1) * 12 + (pitch.at_css("alter")&.text&.to_i || 0)
  end

  def tuning
    @doc.xpath("//staff-tuning").map do |t|
      step = t.at_css("tuning-step")&.text || t.at_css("pitch/step")&.text
      octave = (t.at_css("tuning-octave")&.text || t.at_css("pitch/octave")&.text)&.to_i
      # TablEdit writes tuning-alter (e.g. a flat D); the PDF builder uses pitch/alter.
      alter = (t.at_css("tuning-alter") || t.at_css("pitch/alter"))&.text&.to_i || 0
      midi = step && octave && semitone(step, octave, alter)
      midi && [ t["line"], midi ]
    end.compact.sort_by { |line, _| line.to_i }
  end

  def semitone(step, octave, alter)
    STEP_TO_SEMITONE.key?(step) ? STEP_TO_SEMITONE.fetch(step) + (octave + 1) * 12 + alter : nil
  end

  def time_signatures
    @doc.xpath("//part/measure/time").map do |t|
      beats = t.at_css("beats")&.text
      type_el = t.at_css("beats-type/type") || t.at_css("type")
      [ beats, type_el&.text ]
    end.compact
  end

  def chords
    @doc.xpath("//part/measure/harmony").map do |h|
      measure_el = h.ancestors("measure").first
      [ measure_el && measure_el["number"], h.at_css("root/root-step")&.text, h.at_css("kind")&.text ]
    end
  end

  def sections
    (@doc.xpath("//part/measure/direction/direction-type/text") +
      @doc.xpath("//part/measure/text")).map { |t| t.text.strip }.reject(&:empty?)
  end

  def lyrics
    @doc.at_css("//miscellaneous-field[@name='playtab-lyrics']")&.text
  end

  def techniques
    doc = @doc
    {
      h_po: doc.xpath("//notations/technical/ham-on-end").size + doc.xpath("//notations/technical/pull-off").size,
      slide: doc.xpath("//notations/technical/slide").size,
      bend: doc.xpath("//notations/technical/bend").size,
      slur: doc.xpath("//notations/technical/slur").size
    }
  end
end
