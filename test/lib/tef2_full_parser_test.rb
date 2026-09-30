require "test_helper"

class Tef2FullParserTest < ActiveSupport::TestCase
  test "decodes a TEF2 time signature change and exposes measure signatures" do
    header = {
      measures: 2,
      time_signature: { numerator: 2, denominator: 4 },
      strings: 5,
      component_count: 2
    }
    bytes = Array.new(Tef2::FullParser::HEADER_SIZE + (header[:component_count] * Tef2::FullParser::COMPONENT_SIZE), 0)
    bytes[258, 6] = [ 0, 0, 1, 12, 0, 0 ]
    bytes[264, 6] = [ 128, 2, 123, 16, 0, 0 ]

    components = Tef2::FullParser.parse_components(bytes, header)

    assert_equal({ measure: 1, position: 0, numerator: 1, denominator: 4, type: :time_sig_change }, components[:time_sig_changes].first)
    assert_equal [ { numerator: 2, denominator: 4 }, { numerator: 1, denominator: 4 } ],
      Tef2::FullParser.measure_signatures(header, components[:time_sig_changes])
  end

  test "keeps only the banjo's notes before grouping chords" do
    # Banjo (strings 0-4) and a six-string guitar (5-10): component byte 1
    # is the string slot at the start of the measure.
    header = { measures: 1, time_signature: { numerator: 4, denominator: 4 }, strings: 11, component_count: 2 }
    bytes = Array.new(Tef2::FullParser::HEADER_SIZE + 2 * Tef2::FullParser::COMPONENT_SIZE, 0)
    bytes[258, 6] = [ 0, 2, 4, 12, 0, 0 ]  # banjo string 2, fret 3, eighth
    bytes[264, 6] = [ 0, 7, 6, 6, 0, 0 ]   # guitar, same beat, longer

    components = Tef2::FullParser.parse_components(bytes, header, banjo: 0...5)

    assert_equal [ [ 2, 3, false ] ], components[:notes].map { |note| [ note[:string], note[:fret], note[:is_chord] == true ] }
    assert_equal Tef2::FullParser.duration_ticks(12), components[:notes].first[:tef2_duration]
    # The guitar's note is kept, on its string in the shared numbering.
    assert_equal [ [ 7, 5 ] ], components[:other_notes].map { |note| [ note[:string], note[:fret] ] }
  end

  test "reads a flagged TEF2 effect as its base technique and keeps the full value" do
    header = { measures: 1, time_signature: { numerator: 2, denominator: 4 }, strings: 5, component_count: 1 }
    bytes = Array.new(Tef2::FullParser::HEADER_SIZE + Tef2::FullParser::COMPONENT_SIZE, 0)
    # Effect 66 = 64 + 2, as on Belle of Lexington's printed hammer-ons.
    bytes[258, 6] = [ 0, 0, 1, 12, 66, 0 ]

    note = Tef2::FullParser.parse_components(bytes, header)[:notes].first

    assert_equal 2, note[:technique]
    assert_equal 66, note[:effect1]
  end

  test "limits a time signature change's position offset to its own measure" do
    header = { measures: 3, time_signature: { numerator: 2, denominator: 4 }, strings: 5, component_count: 4 }
    bytes = Array.new(Tef2::FullParser::HEADER_SIZE + (header[:component_count] * Tef2::FullParser::COMPONENT_SIZE), 0)
    bytes[258, 6] = [ 0, 0, 1, 12, 0, 0 ]
    bytes[264, 6] = [ 128, 2, 123, 16, 0, 0 ]
    # Two notes on string 1 in the following, full-length measure.
    bytes[270, 6] = [ 0, 5, 1, 12, 0, 0 ]
    bytes[276, 6] = [ 32, 5, 3, 12, 0, 0 ]

    components = Tef2::FullParser.parse_components(bytes, header)

    assert_equal [ [ 2, 0 ], [ 2, 128 ] ], components[:notes].last(2).map { |note| note.values_at(:measure, :position) }
  end

  test "keeps TEF text component positions and text table indexes" do
    header = {
      measures: 2,
      time_signature: { numerator: 4, denominator: 4 },
      strings: 5,
      component_count: 2
    }
    bytes = Array.new(Tef2::FullParser::HEADER_SIZE + (header[:component_count] * Tef2::FullParser::COMPONENT_SIZE), 0)
    bytes[258, 6] = [ 0, 0, 29, 0, 0, 0 ]
    # Byte 4 bit 5 anchors the second text below the tablature.
    bytes[264, 6] = [ 0, 5, 29, 3, 0x23, 0 ]

    components = Tef2::FullParser.parse_components(bytes, header)

    assert_equal [
      { measure: 0, position: 0, string: 0, text_id: 0, type: :text, below: false },
      { measure: 1, position: 0, string: 0, text_id: 3, type: :text, below: true }
    ], components[:texts]
  end

  test "reads an earlier TablEdit file's 4-byte components" do
    # Positions count 16 units a quarter note, string by string; the fret
    # byte's top bits are the effect (1 = hammer-on).
    components = [
      [ 128, 0, 0x20 | 3, 12 ], # string 3, fret 2, hammer-on, sixteenth
      [ 132, 0, 4, 12 ],        # string 3 a sixteenth later, fret 3
      [ 0, 0, 29, 0 ]           # text 0
    ]
    tail = [ 6, 0 ] + "Intro\0".bytes + early_track(strings: 5, split: 99, program: 105, tuning: [ 62, 57, 54, 50, 66 ])
    bytes = early_tef(components, tail, strings: 5, texts: 1)

    parsed = Tef2::FullParser.parse(bytes)

    assert_equal [ [ 2, 2, 0, 1 ], [ 2, 3, 64, 0 ] ], parsed[:notes].map { |note| note.values_at(:string, :fret, :position, :effect1) }
    assert_equal Tef2::FullParser.duration_ticks(12), parsed[:notes].first[:tef2_duration]
    assert_equal [ 62, 57, 54, 50, 66 ], parsed[:tuning]
    assert_equal [ "Intro" ], parsed[:texts].map { |text| text[:text] }
    document = Nokogiri::XML(Tef2.convert(bytes.pack("C*"))[:musicxml])
    # From the first note to the second, on the notation and tablature staves.
    assert_equal %w[start stop start stop], document.xpath("//hammer-on").map { |mark| mark["type"] }
  end

  test "reads an earlier TablEdit file's instruments from its header" do
    # No track record: the banjo and a bass share the header's 9 strings,
    # the bass's from string 6; open strings in pairs as 84 - pitch.
    bytes = early_tef([ [ 0, 0, 1, 6 ], [ 64 * 5, 0, 4, 6 ] ], [], strings: 0)
    bytes[226, 2] = [ 105, 32 ]
    bytes[230] = 9
    bytes[232] = 5
    [ 62, 59, 55, 50, 67 ].each_with_index { |pitch, index| bytes[208 + 2 * index] = 84 - pitch }
    [ 43, 38, 33, 28 ].each_with_index { |pitch, index| bytes[209 + 2 * index] = 84 - pitch }

    parsed = Tef2::FullParser.parse(bytes)

    assert_equal [ 5, [ 62, 59, 55, 50, 67 ] ], parsed.values_at(:strings, :tuning)
    assert_equal [ [ 0, 0 ] ], parsed[:notes].map { |note| note.values_at(:string, :fret) }
    bass = parsed[:other_parts].sole
    assert_equal [ [ 43, 38, 33, 28 ], 32, [ [ 0, 3 ] ] ], [ bass[:tuning], bass[:instrument], bass[:notes].map { |note| note.values_at(:string, :fret) } ]
  end

  test "splits an earlier TablEdit track that holds two instruments" do
    # Byte 4 is the first instrument's string count, byte 10 the second's sound.
    track = early_track(strings: 11, split: 5, program: 105, second_program: 25, tuning: [ 62, 59, 55, 50, 67, 64, 59, 55, 50, 45, 40 ], name: "Banjo + Guitar")
    bytes = early_tef([ [ 64 * 6, 0, 3, 6 ] ], track, strings: 11)

    parsed = Tef2::FullParser.parse(bytes)

    assert_equal [ "Banjo", [ 62, 59, 55, 50, 67 ] ], [ parsed[:track_data].sole[:name], parsed[:tuning] ]
    guitar = parsed[:other_parts].sole
    assert_equal [ "Guitar", 25, [ 64, 59, 55, 50, 45, 40 ], [ [ 1, 2 ] ] ],
      [ guitar[:name], guitar[:instrument], guitar[:tuning], guitar[:notes].map { |note| note.values_at(:string, :fret) } ]
  end

  test "takes the five-string instrument with a banjo's sound as the banjo part" do
    choose = ->(instruments) { Tef2::FullParser.banjo_instrument(instruments, strings: ->(item) { item[0] }, program: ->(item) { item[1] }) }

    # A melody line with a fiddle's sound ahead of the banjo.
    assert_equal [ 5, 105 ], choose.([ [ 5, 40 ], [ 5, 105 ], [ 6, 25 ] ])
    # Without a banjo's sound, the first five-string instrument.
    assert_equal [ 5, 40 ], choose.([ [ 6, 25 ], [ 5, 40 ], [ 5, 71 ] ])
    # A five-string bass is never the banjo.
    assert_nil choose.([ [ 5, 33 ], [ 6, 25 ] ])
  end

  def early_tef(components, tail, strings:, texts: 0)
    bytes = Array.new(Tef2::FullParser::HEADER_SIZE, 0)
    bytes[200] = 1
    bytes[202] = 4
    bytes[204] = 4
    bytes[205] = 0
    bytes[220] = 120
    bytes[228] = texts
    bytes[240] = strings
    bytes[256] = components.length
    bytes + components.flatten + tail
  end

  def early_track(strings:, split:, program:, tuning:, second_program: 26, name: "")
    [ strings, 0, 0, 0, split, 0, 0xFF, 0xFF, program, 0, second_program, 0 ] + Array.new(8, 0) +
      (tuning.map { |pitch| 96 - pitch } + Array.new(12, 0)).first(12) + (name.bytes + Array.new(16, 0)).first(16) + [ 0, 0 ]
  end
end
