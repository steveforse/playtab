require "test_helper"
require "active_support/testing/constant_stubbing"

class TableditV3ParserTest < ActiveSupport::TestCase
  include ActiveSupport::Testing::ConstantStubbing
  # Some TablEdit 3 files carry the marker reversed ("tbed"); MuseScore's
  # importer notes the same. The format word still identifies the version.
  test "accepts the reversed TablEdit 3 marker" do
    reversed = modern_tef.dup
    reversed[0x38, 4] = "tbed"
    assert Tef2::TableditV3Parser.tabledit_v3?(reversed)
    assert_equal Tef2::TableditV3Parser.parse(modern_tef)[:notes], Tef2::TableditV3Parser.parse(reversed)[:notes]
    other = modern_tef.dup
    other[0x38, 4] = "xxxx"
    refute Tef2::TableditV3Parser.tabledit_v3?(other)
  end

  test "parses the modern TablEdit layout into the native timeline" do
    parsed = Tef2::TableditV3Parser.parse(modern_tef)

    assert_equal 2, parsed[:measures]
    assert_equal({ numerator: 2, denominator: 4 }, parsed[:time_signature])
    assert_equal [ 65, 62, 57, 50, 69 ], parsed[:tuning]
    assert_equal [ [ 0, 0, 0 ], [ 1, 0, 5 ] ], parsed[:notes].map { |note| [ note[:measure], note[:position], note[:fret] ] }
    assert_equal 64, parsed[:notes].first[:tef2_duration]
    assert_equal 1, parsed[:notes].first[:effect1]
    assert_equal 2, parsed[:notes].first[:voice]
    assert_equal [ 1 ], parsed[:notes].first[:fingerings]
    assert_equal 12, parsed[:notes].second[:effect1]
    assert_equal [ 2 ], Tef2::TableditV3Parser.modern_fingerings(3)
    assert_equal [ "T" ], Tef2::TableditV3Parser.modern_fingerings(6)
    assert_equal [ [ 0, 0, 0, "Section" ] ], parsed[:texts].map { |text| [ text[:measure], text[:position], text[:text_index], text[:text] ] }
    assert_equal [ [ 0, 0, "C min" ] ], parsed[:chords].map { |chord| [ chord[:measure], chord[:position], chord[:name] ] }
    assert_equal "LYRICS & CHORDS\n\nVerse text", parsed[:lyrics_text]

    musicxml = Tef2::FullMusicxmlBuilder.build(parsed)
    document = Nokogiri::XML(musicxml)
    assert_equal 2, document.xpath("//part/measure").length
    assert_equal "2", document.at_xpath("//part/measure/attributes/time/beats").text
    assert_equal "4", document.at_xpath("//part/measure/attributes/time/beat-type").text
    # The hammer-on runs from voice 2 into voice 1; the note it ends on joins
    # voice 2 so it can be drawn, and export restores its voice.
    assert_equal %w[start stop], document.xpath("//note[staff='2']//hammer-on").map { |mark| mark["type"] }
    assert_equal [ "TEF voice 1" ], document.xpath("//note[staff='2']//other-technical[starts-with(., 'TEF voice')]").map(&:text)
    assert_equal 2, document.xpath("//bend").length
    assert_equal [ "1" ], document.xpath("//note[staff='2']//fingering").map(&:text)
    assert_empty document.xpath("//technical/notations")
  end

  test "covers TablEdit format guards, tables, readers and duration mappings" do
    refute Tef2::TableditV3Parser.tabledit_v3?(Array.new(10, 0))
    false_magic = Array.new(0xCE, 0); false_magic[0x38, 4] = "nope".bytes
    refute Tef2::TableditV3Parser.tabledit_v3?(false_magic)
    false_format = Array.new(0xCE, 0); false_format[0x38, 4] = "debt".bytes; put_u16(false_format, 0xCC, 9 << 8)
    refute Tef2::TableditV3Parser.tabledit_v3?(false_format)

    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.validate_file!([]) }
    invalid = false_magic.dup; invalid[0x38, 4] = "debt".bytes; put_u16(invalid, 0xCC, 10 << 8); invalid[0x10] = 1
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.validate_file!(invalid) }

    assert_equal [], Tef2::TableditV3Parser.parse_texts(Array.new(0x60, 0))
    text_bytes = Array.new(0x310, 0); put_u32(text_bytes, 0x54, 0x300); put_u16(text_bytes, 0x300, 1); put_u16(text_bytes, 0x302, 4); text_bytes[0x304, 3] = "ABC".bytes
    assert_equal [ "ABC" ], Tef2::TableditV3Parser.parse_texts(text_bytes)
    truncated_text = text_bytes.first(0x305)
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse_texts(truncated_text) }

    assert_equal [], Tef2::TableditV3Parser.parse_chords(Array.new(0x60, 0))
    assert_raises(Tef2::TableditV3Parser::Invalid) do
      chord_error = Array.new(0x80, 0); put_u32(chord_error, 0x58, 0x60); put_u16(chord_error, 0x60, 31); put_u16(chord_error, 0x62, 0)
      Tef2::TableditV3Parser.parse_chords(chord_error)
    end

    indirect = Array.new(0x310, 0); put_u32(indirect, 0x40, 0x300); put_u16(indirect, 0x300, 4); indirect[0x302, 3] = "ABC".bytes
    assert_equal "ABC", Tef2::TableditV3Parser.indirect_text(indirect, 0x40)
    assert_equal "", Tef2::TableditV3Parser.indirect_text(Array.new(0x50, 0), 0x40)
    truncated_indirect = [ 0 ] * 0x44; put_u32(truncated_indirect, 0x40, 0xFF)
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.indirect_text(truncated_indirect, 0x40) }

    assert_equal [ [], [ 0 ], [ 1 ], [ 2 ], [ 3 ], [ 4 ], [ "T" ] ], (0..6).map { |value| Tef2::TableditV3Parser.modern_fingerings(value) }
    assert_equal "é", Tef2::TableditV3Parser.decode_text([ 0xE9 ])
    assert_equal "\u0081", Tef2::TableditV3Parser.decode_text([ 0x81 ])
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.duration_ticks(20) }
    # 16 is the dotted 64th (other instruments' parts use it).
    assert_equal 24, Tef2::TableditV3Parser.duration_ticks(16)
    assert_equal 1024, Tef2::TableditV3Parser.duration_ticks(0)
    assert_equal 16, Tef2::TableditV3Parser.duration_ticks(17)
    assert_equal 1536, Tef2::TableditV3Parser.duration_ticks(31)

    notes = [ { measure: 0, position: 0, tef2_duration: 4 }, { measure: 0, position: 0, tef2_duration: 8 }, { measure: 1, position: 0, tef2_duration: 2 } ]
    assert_equal notes, Tef2::TableditV3Parser.assign_chord_durations(notes)
    assert_equal true, notes[0][:is_chord]
  end

  test "covers TablEdit section and low-level reader failures" do
    measures = [ { length_units: 64 }, { length_units: 64 } ]
    assert_equal [ 1, 0 ], Tef2::TableditV3Parser.locate_measure([ 0, 64, 128 ], 64)
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.locate_measure([ 0, 64 ], 64) }

    gap = Array.new(0x220, 0)
    put_u32(gap, 0x3C, 0x200); put_u32(gap, 0x200, 0); gap[0x204] = 0x33; put_u32(gap, 0x20C, 0xFFFFFFFF)
    assert_equal [ [], 1, [], [], [], [], [], [], [] ], Tef2::TableditV3Parser.parse_contents(gap, measures, 5)
    ending = gap.dup
    ending[0x204, 8] = [ 0xB7, 1, 0xC1, 0, 0, 0, 0, 0 ]
    parsed_ending = Tef2::TableditV3Parser.parse_contents(ending, measures, 5)
    assert_equal({ measure: 0, position: 0, ending_number: 1, ending_flags: 0, is_open: true, is_close: true, type: :ending }, parsed_ending[4].first)
    accent = gap.dup
    accent[0x204] = 0x37
    assert_empty Tef2::TableditV3Parser.parse_contents(accent, measures, 5)[4]
    tempo = gap.dup
    tempo[0x204, 8] = [ 0xFE, 90, 0, 0, 0, 0, 0, 0 ]
    assert_equal [ 90 ], Tef2::TableditV3Parser.parse_contents(tempo, measures, 5)[5].map { |change| change[:tempo] }
    truncated = gap.first(0x208)
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse_contents(truncated, measures, 5) }

    reader = Tef2::TableditV3Parser::Reader.new([ 255, 1, 2, 3, 4, 5, 4, 0, 65, 66, 67, 0 ], 0)
    assert_equal 255, reader.u8
    assert_equal 1, reader.i8
    assert_equal 770, reader.u16
    assert_equal 4, reader.u8
    assert_equal [ 5, 4 ], reader.bytes(2)
    assert_equal "ABC", Tef2::TableditV3Parser::Reader.new([ 4, 0, 65, 66, 67, 0 ], 0).text
    assert_raises(IndexError) { reader.require!(100) }
    assert_raises(IndexError) { Tef2::TableditV3Parser::Reader.new([ 0, 0 ], -1).require!(1) }
    assert_raises(IndexError) { Tef2::TableditV3Parser::Reader.new([ 0, 0 ], 0).text }
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.read_u16([ 0 ], 0) }
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.read_u32([ 0 ], 0) }

    truncated_measures = Array.new(0x64, 0); put_u32(truncated_measures, 0x5C, 0x63)
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse_measures(truncated_measures) }
    truncated_instruments = Array.new(0x68, 0); put_u32(truncated_instruments, 0x60, 0x67)
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse_instruments(truncated_instruments) }
    truncated_chords = Array.new(0x80, 0); put_u32(truncated_chords, 0x58, 0x7F)
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse_chords(truncated_chords) }
  end

  test "rejects malformed version protection and section limits" do
    [
      [ 0x38, "nope".bytes ],
      [ 0xCC, [ 4, 9 ] ],
      [ 0x10, [ 1, 0, 0, 0 ] ],
      [ 0x100, [ 7, 0 ] ],
      [ 0x102, [ 0, 0 ] ],
      [ 0x10C, [ 0 ] ],
      [ 0x10D, [ 0 ] ],
      [ 0x10C, [ 3 ] ],
      [ 0x140, [ 67, 0 ] ],
      [ 0x142, [ 0, 0 ] ],
      [ 0x144, [ 0, 0 ] ]
    ].each do |offset, data|
      bytes = modern_tef.bytes
      bytes[offset, data.length] = data
      assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse(bytes) }
    end
  end

  test "requires a note and skips missing text and chord definitions" do
    bytes = modern_tef.bytes
    bytes[0x211] = 99
    bytes[0x21D] = 99
    parsed = Tef2::TableditV3Parser.parse(bytes)
    assert_empty parsed[:texts]
    assert_empty parsed[:chords]
    bytes[0x204] = 0x33
    bytes[0x228] = 0x33
    assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse(bytes) }
  end

  test "short headers have no reading list and chord diagrams default the opening fret" do
    assert_empty Tef2::TableditV3Parser.parse_reading_list([])
    bytes = modern_tef.bytes
    bytes[0x363] = 0
    assert_equal 1, Tef2::TableditV3Parser.parse_chords(bytes).first[:first_fret]
  end

  test "enforces the content record limit without processing a hundred thousand records" do
    bytes = modern_tef.bytes
    measures = Tef2::TableditV3Parser.parse_measures(bytes)
    stub_const(Tef2::TableditV3Parser, :MAX_RECORDS, 2) do
      error = assert_raises(Tef2::TableditV3Parser::Invalid) { Tef2::TableditV3Parser.parse_contents(bytes, measures, 5) }
      assert_equal "Too many TablEdit content records", error.message
    end
    assert_equal 100_000, Tef2::TableditV3Parser::MAX_RECORDS
  end

  private

  def modern_tef
    bytes = Array.new(0x600, 0)
    put_u16(bytes, 0, 16)
    put_u16(bytes, 2, 769)
    put_u16(bytes, 4, 162)
    put_u16(bytes, 6, 100)
    bytes[0x38, 4] = "debt".bytes
    put_u32(bytes, 0x3C, 0x200)
    put_u32(bytes, 0x5C, 0x100)
    put_u32(bytes, 0x60, 0x140)
    put_u16(bytes, 0xCA, 4)
    put_u16(bytes, 0xCC, 0x0A04)

    put_u16(bytes, 0x100, 12)
    put_u16(bytes, 0x102, 2)
    2.times do |index|
      offset = 0x108 + (index * 8)
      bytes[offset, 8] = [ 0, 0, 0, 32, 4, 2, 0, 0 ]
    end

    put_u16(bytes, 0x140, 68)
    put_u16(bytes, 0x142, 1)
    instrument = [ 5, 0, 0, 0, 0, 0, 0, 0, 105, 0, 1, 0, 0, 0, 60, 0, 0, 0, 0, 0 ]
    instrument.concat([ 31, 34, 39, 46, 27 ]).concat(Array.new(7, 0))
    instrument.concat("Banjo".bytes).concat(Array.new(31, 0))
    bytes[0x144, 68] = instrument

    put_u32(bytes, 0x54, 0x300)
    bytes[0x300, 2] = [ 1, 0 ]
    bytes[0x302, 2] = [ 8, 0 ]
    bytes[0x304, 7] = "Section".bytes
    bytes[0x30B] = 0
    put_u32(bytes, 0x58, 0x340)
    put_u16(bytes, 0x340, 36)
    put_u16(bytes, 0x342, 1)
    chord = [ 0, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255 ]
    chord.concat("C min".bytes, [ 0 ])
    chord.concat(Array.new(11, 0), [ 1 ], Array.new(4, 0))
    bytes[0x344, 36] = chord

    put_u32(bytes, 0x4C, 0x380)
    bytes[0x380, 2] = [ 28, 0 ]
    bytes[0x382, 27] = "LYRICS & CHORDS\n\nVerse text".bytes
    bytes[0x39D] = 0

    put_u32(bytes, 0x200, 0)
    bytes[0x204, 8] = [ 1, 0x4C, 0x31, 0, 0, 0, 2, 0 ]
    put_u32(bytes, 0x20C, 0)
    bytes[0x210, 8] = [ 0x35, 0, 0, 0, 0, 0, 0, 0 ]
    put_u32(bytes, 0x218, 0)
    bytes[0x21C, 8] = [ 0x39, 0, 0, 0, 0, 0, 0, 0 ]
    put_u32(bytes, 0x224, 32 * 5 * 8)
    bytes[0x228, 8] = [ 6, 0x4C, 12, 0, 0, 0, 0, 0 ]
    put_u32(bytes, 0x230, 0xFFFFFFFF)
    bytes.pack("C*")
  end

  def put_u16(bytes, offset, value)
    bytes[offset, 2] = [ value & 0xFF, (value >> 8) & 0xFF ]
  end

  def put_u32(bytes, offset, value)
    bytes[offset, 4] = [ value & 0xFF, (value >> 8) & 0xFF, (value >> 16) & 0xFF, (value >> 24) & 0xFF ]
  end

  def put_u16(bytes, offset, value)
    bytes[offset, 2] = [ value & 0xFF, (value >> 8) & 0xFF ]
  end

  test "imports the banjo from a file with other TablEdit instruments" do
    note = ->(string, fret, position) { { measure: 0, position: position, duration: 256, string: string, fret: fret, effect1: 0, effect2: 0, effect3: 0, tie: false, grace: false } }
    model = Tef2::Exporter::Model.new(title: "Band", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ note.(0, 2, 0), note.(4, 0, 256) ], texts: [], chords: [], lyrics: nil, warnings: [])
    bytes = Tef2::Exporter::TableditWriter.build(model).bytes
    u32 = ->(at) { bytes[at, 4].pack("C*").unpack1("V") }
    # A six-string guitar module ahead of the banjo: 11 strings in all, the
    # banjo's first string at 6.
    instruments = bytes[u32.(0x60), 4 + 68]
    guitar = instruments[4, 68].dup
    guitar[0, 2] = [ 6, 0 ]
    guitar[32, 36] = "Guitar".bytes + Array.new(30, 0)
    records = []
    at = u32.(0x3C)
    offset = u32.(at)
    at += 4
    while offset != 0xFFFFFFFF
      slot = offset >> 3
      records << [ (((slot / 5) * 11 + 6 + slot % 5) << 3), bytes[at, 8] ]
      offset = u32.(at + 8)
      at += 12
    end
    records << [ ((128 / 16 * 11 + 2) << 3), [ 4, 0x4C, 0, 0, 0, 0, 0, 0 ] ] # a guitar note
    records.sort_by!(&:first)
    content = [ records.first.first ].pack("V").bytes
    records.each_with_index { |(_, record), index| content.concat(record + [ records[index + 1]&.first || 0xFFFFFFFF ].pack("V").bytes) }
    put = ->(field, section) { bytes[field, 4] = [ bytes.length ].pack("V").bytes; bytes.concat(section) }
    put.(0x60, [ 68, 0, 2, 0 ] + guitar + instruments[4, 68])
    put.(0x3C, content)

    parsed = Tef2::TableditV3Parser.parse(bytes)
    assert_equal [ [ 0, 2 ], [ 4, 0 ] ], parsed[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) }
    assert_equal [ 5, [ 62, 59, 55, 50, 67 ] ], parsed.values_at(:strings, :tuning)
    assert_equal [ "Guitar" ], parsed[:other_instruments]
    # The guitar's note becomes its own part, on the guitar's strings.
    assert_equal [ [ "Guitar", [ [ 2, 3 ] ] ] ], parsed[:other_parts].map { |part| [ part[:name], part[:notes].map { |note| note.values_at(:string, :fret) } ] }
    document = Nokogiri::XML(Tef2.convert(bytes.pack("C*"))[:musicxml])
    assert_equal %w[Band Guitar], document.xpath("//score-part/part-name").map(&:text)
    assert_equal [ "3" ], document.xpath("//part[@id='P2']//note[staff='2' and not(rest)]//fret").map(&:text)
  end
end
