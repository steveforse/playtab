# frozen_string_literal: true

require_relative "tef2/parser"
require_relative "tef2/timeline"
require_relative "tef2/musicxml_builder"
require_relative "tef2/full_parser"
require_relative "tef2/repeat_map"
require_relative "tef2/reading_list"
require_relative "tef2/full_musicxml_builder"
require_relative "tef2/tabledit_v3_parser"
require_relative "tef2/exporter"

module Tef2
  class Error < StandardError; end
  class Invalid < Error; end

  # High-level conversion from TEF2 bytes to MusicXML
  # Uses the full native parser for TEF2 and TablEdit 3.00 files.
  def self.convert(bytes)
    result = try_full_parse(bytes)
    return result if result

    try_native_parse(bytes)
  rescue Parser::Invalid, FullParser::Invalid, TableditV3Parser::Invalid => e
    raise Invalid, e.message
  end

  def self.apply_reading_list(parsed)
    guides, warnings = ReadingList.decode(parsed[:reading_list] || [], parsed[:measures])
    parsed[:reading_guides] = guides
    warnings
  end

  # A TEF2 file's repeat table is its reading list: measure ranges played
  # one after another (Grey Eagle's 1-8, 1-24 plays the A part twice, then
  # the rest), checked against the corpus's printed repeat signs. When the
  # list cannot be turned into repeats at all (Johnson Boys' list skips its
  # printed second ending), the earlier pattern rules decode what they can.
  def self.apply_tef2_repeats(parsed)
    entries = parsed[:repeats].reject { |entry| entry[:start].zero? && entry[:length].zero? }
    sequences = entries.map { |entry| [ entry[:start], entry[:length] ] }
    guides, warnings = ReadingList.decode(sequences, parsed[:measures])
    if guides&.any? { |bar| bar[:forward] || bar[:backward].positive? || bar[:endings].any? }
      parsed[:reading_guides] = guides
      unless ReadingList.follows?(guides, sequences, parsed[:measures]) || warnings.any?
        warnings << "The repeats shown do not reproduce TablEdit's exact playing order (for example a part played three times)."
      end
      return warnings
    end

    records, warnings, decoded = RepeatMap.decode(entries, parsed[:measures])
    parsed[:endings] = (parsed[:endings] || []) + records
    # A single range ending at the last measure is the rest of the tune,
    # not a repeat.
    skipped = entries.count { |entry| entries.count { |other| other[:start] == entry[:start] } == 1 && entry[:length] == parsed[:measures] }
    if entries.length - skipped > decoded
      warnings << "Some of the TEF2 playing order could not be shown as repeats; the score may play some measures fewer times than TablEdit."
    end
    warnings
  end

  # Full native TEF2 parser (complete implementation)
  def self.try_full_parse(bytes)
    tabledit_v3 = TableditV3Parser.tabledit_v3?(bytes)
    parser = tabledit_v3 ? TableditV3Parser : FullParser
    parsed = parser.parse(bytes)

    # Validate we got meaningful data
    raise FullParser::Invalid, "No notes parsed" if parsed[:notes].empty?

    repeat_warnings = tabledit_v3 ? apply_reading_list(parsed) : apply_tef2_repeats(parsed)

    musicxml = FullMusicxmlBuilder.build(parsed)
    warnings = [
      tabledit_v3 ? "Native Ruby TablEdit 3.00 conversion" : "Native Ruby TEF2 conversion (full)"
    ] + repeat_warnings
    unknown_annotations = parsed[:annotations].values.uniq - [ 2, 3, 4, 5, 6, 18 ]
    suppressed = unknown_annotations & Tef2::FullMusicxmlBuilder::SUPPRESSED_ANNOTATIONS
    unless suppressed.empty?
      warnings << "TEF annotation codes with no visible TefView rendering are omitted: #{suppressed.sort.join(', ')}."
    end
    unless (unknown_annotations - suppressed).empty?
      warnings << "TEF fingering codes without a known finger mapping are shown as TEF code labels."
    end
    unsupported_effects = unsupported_effect_codes(parsed[:notes])
    unless unsupported_effects.empty?
      warnings << "Unsupported TEF effect codes are preserved as TEF technical metadata: #{unsupported_effects.join(', ')}."
    end
    capo = (parsed[:track_data] || []).map { |track| track[:capo].to_i }.max.to_i
    if parsed[:other_instruments].to_a.any?
      warnings << "Only the banjo is imported; other TablEdit instruments (#{parsed[:other_instruments].join(', ')}) and their #{parsed[:other_instrument_notes]} notes are left out."
    end
    unknown_marks = (parsed[:score_marks] || []).select { |mark| mark[:unknown] }.map { |mark| format("0x%02X", mark[:bytes].first) }
    unless unknown_marks.empty?
      warnings << "TablEdit records of an unknown kind (#{unknown_marks.tally.map { |kind, count| "#{kind} ×#{count}" }.join(', ')}) are kept for TEF export but not shown."
    end
    unless parsed[:aligned_lyrics].to_s.delete("\0").empty?
      warnings << "TablEdit lyrics aligned to notes are kept for TEF export but not shown under the notes."
    end
    if capo.positive?
      warnings << "Capo #{capo}: 5th-string fret numbers are displayed relative to the capo, matching the printed tab; other strings are unchanged."
    end
    { musicxml: musicxml, warnings: warnings }
  rescue FullParser::Invalid, TableditV3Parser::Invalid => e
    raise e
  rescue => e
    # If full parser fails, fall back
    nil
  end

  def self.unsupported_effect_codes(notes)
    notes.flat_map do |note|
      effect1 = note[:effect1].to_i
      effect2 = note[:effect2].to_i
      effect3 = note[:effect3]
      values = []
      values << "effect1=#{effect1}" unless (0..15).cover?(effect1)
      low = effect2 & 0x0F
      values << "effect2=#{low}" unless [ 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15 ].include?(low)
      values << "effect3=#{effect3.to_i}" if effect3 && !(0..11).cover?(effect3.to_i)
      values
    end.uniq.sort
  end

  # Simple native Ruby parser (fallback for basic subset)
  def self.try_native_parse(bytes)
    parsed = Parser.parse(bytes)
    timeline = Timeline.build(measures: parsed[:measures], components: parsed[:components])
    musicxml = MusicXmlBuilder.build(
      measures: parsed[:measures],
      timeline: timeline,
      annotations: parsed[:annotations]
    )
    { musicxml: musicxml, warnings: [ "Native Ruby TEF2 conversion (fallback - limited)" ] }
  rescue Parser::Invalid => e
    raise Invalid, e.message
  end
end
