require "test_helper"

class Tef2ReadingListTest < ActiveSupport::TestCase
  test "ignores malformed textual ranges and rejects missing playback instructions" do
    assert_equal [ [ 1, 4 ], [ 7, 8 ] ], Tef2::ReadingList.parse("1-4,garbage,7-8,9-,x-2")
    assert_not Tef2::ReadingList.follows?(nil, [ [ 1, 4 ] ], 4)
    assert_not Tef2::ReadingList.follows?([ Tef2::ReadingList.blank_bar ], [], 1)
  end

  test "an unmatched forward repeat plays once and a missing coda continues to the end" do
    bars = Array.new(4) { Tef2::ReadingList.blank_bar }
    bars[0][:forward] = true
    assert_equal [ 0, 1, 2, 3 ], Tef2::ReadingList.playback_order(bars)
    bars[1][:to_coda] = true
    bars[2][:dacapo] = true
    assert_equal [ 0, 1, 2, 0, 1, 2, 3 ], Tef2::ReadingList.playback_order(bars)
  end

  test "decodes repeats, endings and jumps that play in the reading-list order" do
    {
      "plain repeat played three times" => [ [ [ 1, 4 ], [ 1, 4 ], [ 1, 4 ], [ 5, 8 ] ], 8 ],
      "first and second endings" => [ [ [ 1, 8 ], [ 1, 7 ], [ 9, 17 ], [ 10, 16 ], [ 18, 18 ] ], 18 ],
      "two-measure endings" => [ [ [ 1, 11 ], [ 2, 9 ], [ 12, 14 ] ], 14 ],
      "a repeat right after the first ending" => [ [ [ 1, 4 ], [ 1, 3 ], [ 5, 8 ], [ 5, 8 ] ], 8 ],
      "a long first ending" => [ [ [ 1, 26 ], [ 2, 8 ], [ 27, 27 ] ], 27 ],
      "D.C. al Coda" => [ [ [ 1, 8 ], [ 1, 8 ], [ 9, 12 ], [ 1, 6 ], [ 13, 14 ] ], 14 ],
      "D.S. al Coda" => [ [ [ 1, 8 ], [ 1, 8 ], [ 9, 12 ], [ 3, 6 ], [ 13, 14 ] ], 14 ],
      "D.C. al Fine" => [ [ [ 1, 12 ], [ 1, 6 ] ], 12 ]
    }.each do |name, (list, measures)|
      bars, warnings = Tef2::ReadingList.decode(list, measures)
      expected = list.flat_map { |from, to| ((from - 1)..(to - 1)).to_a }
      assert_equal expected, Tef2::ReadingList.playback_order(bars), name
      assert_empty warnings, name
      assert_equal list.flat_map { |from, to| (from..to).to_a }, Tef2::ReadingList.sequences(Tef2::ReadingList.playback_order(bars)).flat_map { |from, to| (from..to).to_a }, name
    end

    bars, = Tef2::ReadingList.decode([ [ 1, 8 ], [ 1, 7 ], [ 9, 10 ] ], 10)
    assert_equal [ true, 2, [ 1 ] ], [ bars[0][:forward], bars[7][:backward], bars[7][:endings] ]
    assert_equal [ 2 ], bars[8][:endings]
    long, = Tef2::ReadingList.decode([ [ 1, 26 ], [ 2, 8 ], [ 27, 27 ] ], 27)
    assert_equal [ [ 1 ], [ 1 ], [ 2 ], [] ], [ 8, 25, 26, 7 ].map { |index| long[index][:endings] }
    coda, = Tef2::ReadingList.decode([ [ 1, 8 ], [ 1, 8 ], [ 9, 12 ], [ 3, 6 ], [ 13, 14 ] ], 14)
    assert_equal [ 2, 5, 11, 12 ], [ :segno, :to_coda, :dalsegno, :coda ].map { |mark| coda.index { |bar| bar[mark] } }
  end

  test "decodes a part played three times, spacer measures and a D.C. before closing measures" do
    # Squirrel Hunters: the B part plays three times, twice through the
    # first ending.
    list = [ [ 1, 8 ], [ 1, 16 ], [ 9, 16 ], [ 9, 15 ], [ 17, 17 ] ]
    bars, warnings = Tef2::ReadingList.decode(list, 17)
    assert_empty warnings
    assert_equal [ 3, [ 1, 2 ], [ 3 ] ], [ bars[15][:backward], bars[15][:endings], bars[16][:endings] ]
    assert Tef2::ReadingList.follows?(bars, list, 17)

    # Music for a Found Harmonium skips an empty spacer measure.
    _, warnings = Tef2::ReadingList.decode([ [ 1, 4 ], [ 6, 8 ] ], 8, empty: [ 4 ])
    assert_empty warnings

    # Frosty the Snowman: numbered endings, then printed measures after the list.
    list = [ [ 1, 8 ], [ 1, 7 ], [ 9, 17 ], [ 1, 7 ], [ 18, 18 ] ]
    bars, warnings = Tef2::ReadingList.decode(list, 27, empty: [ 18 ])
    assert_empty warnings
    assert_equal [ 3 ], bars[17][:endings]
    assert Tef2::ReadingList.follows?(bars, list, 27, empty: [ 18 ])
  end

  test "decodes numbered endings that each repeat back" do
    # Frosty the Snowman: 1-8, 1-7 9-17, 1-7 18 prints as 1. :|| 2. :|| 3.
    list = [ [ 1, 8 ], [ 1, 7 ], [ 9, 17 ], [ 1, 7 ], [ 18, 18 ] ]
    bars, warnings = Tef2::ReadingList.decode(list, 18)
    assert_empty warnings
    assert bars[0][:forward]
    assert_equal [ [ 1 ], 2 ], bars[7].values_at(:endings, :backward)
    assert_equal [ [ 2 ], 0 ], bars[8].values_at(:endings, :backward)
    assert_equal [ [ 2 ], 3 ], bars[16].values_at(:endings, :backward)
    assert_equal [ 3 ], bars[17][:endings]
    assert bars.none? { |bar| bar[:dacapo] || bar[:coda] }
    assert_equal list.flat_map { |from, to| (from..to).to_a }, Tef2::ReadingList.playback_order(bars).map { |index| index + 1 }
  end

  test "skips a first ending after a D.S. on the way to the coda" do
    # Silver Bell's form: A with first and second endings, B, D.S. back to
    # the A, then To Coda. After the jump only the second ending plays.
    bars, = Tef2::ReadingList.decode([ [ 1, 9 ], [ 2, 6 ], [ 10, 44 ], [ 2, 9 ], [ 2, 6 ], [ 10, 27 ], [ 45, 45 ] ], 45)
    order = Tef2::ReadingList.playback_order(bars).map { |index| index + 1 }
    assert_equal (1..9).to_a + (2..6).to_a + (10..44).to_a + (2..6).to_a + (10..27).to_a + [ 45 ], order
  end

  test "warns about reading lists it cannot play as written" do
    assert_equal [ nil, [] ], Tef2::ReadingList.decode([], 4)
    bars, warnings = Tef2::ReadingList.decode([ [ 1, 9 ] ], 4)
    assert_nil bars
    assert_match(/outside the score/, warnings.first)

    # Measures after the list's end are printed, and the score plays them.
    _, warnings = Tef2::ReadingList.decode([ [ 1, 16 ], [ 9, 16 ] ], 21)
    assert_empty warnings
    _, warnings = Tef2::ReadingList.decode([ [ 1, 4 ], [ 7, 8 ] ], 8)
    assert_match(/skips from measure 4 to 7/, warnings.first)
    _, warnings = Tef2::ReadingList.decode([ [ 1, 4 ], [ 1, 4 ], [ 5, 8 ], [ 1, 2 ], [ 9, 10 ], [ 1, 2 ] ], 10)
    assert_match(/only the first D.C.\/D.S./, warnings.first)
    _, warnings = Tef2::ReadingList.decode([ [ 1, 9 ], [ 2, 6 ], [ 10, 44 ], [ 2, 9 ], [ 2, 6 ], [ 10, 27 ], [ 45, 45 ] ], 45)
    assert_match(/repeats play once/, warnings.first)
    # A repeat nested in a repeat has no plain MusicXML form here.
    _, warnings = Tef2::ReadingList.decode([ [ 1, 2 ], [ 1, 4 ], [ 1, 2 ], [ 1, 4 ] ], 4)
    assert_match(/repeats play once/, warnings.first)
    assert_equal [], Tef2::ReadingList.sequences((0..5).to_a)
  end

  test "round trips a TEF3 reading list through MusicXML and export" do
    list = [ [ 1, 4 ], [ 1, 3 ], [ 5, 8 ], [ 5, 8 ] ]
    bytes = tef3_with_reading_list(list, 8)
    parsed = Tef2::TableditV3Parser.parse(bytes)
    assert_equal list, parsed[:reading_list]

    musicxml = Tef2.convert(bytes)[:musicxml]
    document = Nokogiri::XML(musicxml)
    assert_equal %w[forward backward forward backward], document.xpath("//repeat").map { |repeat| repeat["direction"] }
    assert_equal [ %w[1 start], %w[1 stop] ], document.xpath("//ending").map { |ending| [ ending["number"], ending["type"] ] }

    result = Tef2::Exporter.export({ "version" => 2, "title" => "Reading", "source" => musicxml }, version: "tef3")
    assert_equal [ [ 1, 4 ], [ 1, 3 ], [ 5, 8 ], [ 5, 8 ] ], Tef2::TableditV3Parser.parse(result[:bytes])[:reading_list]
    refute result[:warnings].any? { |warning| warning.include?("repeat") }
    # TEF2 keeps the same playing order in its repeat table, which import
    # reads back as the reading list.
    tef2 = Tef2::Exporter.export({ "version" => 2, "title" => "Reading", "source" => musicxml }, version: "tef2")
    refute tef2[:warnings].any? { |warning| warning.include?("written order") }
    table = Tef2::FullParser.parse(tef2[:bytes])[:repeats].map { |entry| [ entry[:start], entry[:length] ] }
    assert_equal list, table
    reimported = Nokogiri::XML(Tef2.convert(tef2[:bytes])[:musicxml])
    assert_equal %w[forward backward forward backward], reimported.xpath("//repeat").map { |repeat| repeat["direction"] }

    coda = Tef2.convert(tef3_with_reading_list([ [ 1, 3 ], [ 1, 3 ], [ 4, 7 ], [ 2, 2 ], [ 8, 8 ] ], 8))
    document = Nokogiri::XML(coda[:musicxml])
    assert_equal 1, document.xpath("//measure[2]/direction/direction-type/segno").length
    assert_equal [ "coda" ], document.xpath("//measure[2]/sound/@tocoda").map(&:value)
    assert_equal [ "segno" ], document.xpath("//measure[7]/sound/@dalsegno").map(&:value)
    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Coda", "source" => coda[:musicxml] }, version: "tef3")
    # Export may join ranges that play on without a jump (1-3, 4-7 as 1-7).
    played = ->(list) { list.flat_map { |from, to| (from..to).to_a } }
    assert_equal played.([ [ 1, 3 ], [ 1, 3 ], [ 4, 7 ], [ 2, 2 ], [ 8, 8 ] ]), played.(Tef2::TableditV3Parser.parse(exported[:bytes])[:reading_list])
    assert_empty Tef2::TableditV3Parser.parse(exported[:bytes])[:texts]
  end

  test "rejects malformed reading lists" do
    bytes = tef3_with_reading_list([ [ 1, 2 ] ], 2).bytes
    pointer = bytes[0x80, 4].pack("C*").unpack1("V")
    bytes[pointer] = 2
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse(bytes) }
    bytes[pointer] = 32
    bytes[pointer + 2] = 3
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse(bytes) }
  end

  private

  def tef3_with_reading_list(list, measures)
    notes = measures.times.map do |measure|
      { measure: measure, position: 0, duration: 1024, string: 2, fret: measure % 12, effect1: 0, effect2: 0, effect3: 0, tie: false, grace: false }
    end
    model = Tef2::Exporter::Model.new(
      title: "Reading", tempo: 120, tuning: [ 62, 59, 55, 50, 67 ], measures: Array.new(measures) { { numerator: 4, denominator: 4 } },
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], reading_list: list
    )
    Tef2::Exporter::TableditWriter.build(model)
  end
end
