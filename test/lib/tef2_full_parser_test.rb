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
end
