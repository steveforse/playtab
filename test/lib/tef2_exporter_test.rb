require "test_helper"

class Tef2ExporterTest < ActiveSupport::TestCase
  test "round trips imported metadata and techniques through TEF2" do
    result = Tef2::Exporter.export(imported_document, version: "tef2")
    parsed = Tef2::FullParser.parse(result[:bytes])

    assert_equal "Imported", result[:bytes].byteslice(0, 8).delete("\0")
    assert_equal 3, result[:bytes].getbyte(205)
    assert_equal 480, result[:bytes].byteslice(226, 2).unpack1("v")
    assert_equal 2, result[:bytes].byteslice(230, 2).unpack1("v")
    assert_equal 1, result[:bytes].getbyte(239)
    assert_equal 632, result[:bytes].byteslice(246, 2).unpack1("v")
    assert_equal 163, result[:bytes].getbyte(249)
    footer = result[:bytes].byteslice(-Tef2::Exporter::LegacyWriter::FOOTER_SIZE, Tef2::Exporter::LegacyWriter::FOOTER_SIZE)
    assert_equal "Page &p / &n", footer.byteslice(96, 12)
    assert_equal "&c&2&t &c&6&s &r&3&m ", footer.byteslice(224, 21).delete("\0")
    assert_equal "&r&3&t - &3&s ", footer.byteslice(352, 15).delete("\0")

    tail_offset = Tef2::FullParser::HEADER_SIZE + parsed[:component_count] * Tef2::FullParser::COMPONENT_SIZE
    parsed[:texts].length.times do
      length = result[:bytes].getbyte(tail_offset)
      assert_equal 0, result[:bytes].getbyte(tail_offset + 1)
      tail_offset += length + 2
    end
    tail_offset += parsed[:chords].length * 32
    lyrics_length = result[:bytes].byteslice(tail_offset, 2).unpack1("v")
    assert result[:bytes].byteslice(tail_offset + 2, 9).start_with?("LYRICS &")
    assert_equal 0, result[:bytes].getbyte(tail_offset + 2 + lyrics_length - 1)
    tail_offset += lyrics_length + 2
    assert_equal 5, result[:bytes].getbyte(tail_offset)
    assert_equal 99, result[:bytes].getbyte(tail_offset + 4)
    assert_equal 16, result[:bytes].getbyte(tail_offset + 16)
    assert_equal 7, result[:bytes].getbyte(tail_offset + 17)
    assert_equal "Imported", result[:bytes].byteslice(tail_offset + 32, 16).delete("\0")
    assert_equal 480, result[:bytes].length - tail_offset - 50
    chord_offset = Tef2::FullParser::HEADER_SIZE + parsed[:component_count] * Tef2::FullParser::COMPONENT_SIZE
    parsed[:texts].each { |text| chord_offset += result[:bytes].getbyte(chord_offset) + 2 }
    assert_equal [ 0, 0, 0, 0, 0, 255 ], result[:bytes].byteslice(chord_offset, 6).bytes
    assert_equal [ "Verse" ], parsed[:texts].map { |text| text[:text] }
    assert_equal [ "G" ], parsed[:chords].map { |chord| chord[:name] }
    assert_includes parsed[:lyrics_text], "LYRICS & CHORDS"
    assert_includes parsed[:lyrics_text], "Row one"
    assert_equal [ 1, 2, 3, 4 ], parsed[:notes].map { |note| note[:effect1] }
    assert_equal [ 2, 3, 6, 5 ], parsed[:notes].map { |note| note[:annotation] }

    model = Tef2::Exporter::Model.new(
      title: "Overlapping annotations", tempo: 120, tuning: [ 62, 59, 55, 50, 67 ],
      measures: [ { numerator: 4, denominator: 4 } ],
      notes: [
        { measure: 0, position: 0, duration: 256, string: 0, fret: 0, effect1: 0, effect2: 0, effect3: 0, annotation: nil },
        { measure: 0, position: 0, duration: 256, string: 0, fret: 3, effect1: 0, effect2: 0, effect3: 0, annotation: nil }
      ],
      texts: [ { measure: 0, position: 0, text: "Verse" }, { measure: 0, position: 0, text: "Verse" } ],
      chords: [ { measure: 0, position: 0, name: "C" }, { measure: 0, position: 0, name: "C" } ],
      lyrics: nil, warnings: []
    )
    bytes = Tef2::Exporter::LegacyWriter.build(model)
    component_count = bytes.byteslice(256, 2).unpack1("v")
    locations = component_count.times.map do |index|
      bytes.byteslice(258 + index * 6, 2).unpack1("v")
    end
    assert_equal locations.uniq.sort, locations.sort
    assert_equal 3, component_count
    occupied = (0...(5 * 256)).to_h { |position| [ position, true ] }
    assert_equal [ nil, nil ], Tef2::Exporter::LegacyWriter.available_marker_position(
      { measure: 0, position: 0, string: 0 }, occupied
    )

    chord_model = Tef2::Exporter::Model.from(
      "version" => 2,
      "title" => "Chord positions",
      "source" => <<~XML
        <score-partwise><part><measure number="1"><attributes><divisions>960</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
        <direction data-playtab-string="4"><direction-type><words>Verse</words></direction-type><offset>240</offset></direction><direction data-playtab-string="4"><direction-type><words>Verse</words></direction-type><offset>240</offset></direction>
        <harmony data-playtab-string="3" data-playtab-strings="0,2,2,1,-1" data-playtab-first-fret="2"><root><root-step>G</root-step></root><kind text=" min">major</kind><offset>240</offset></harmony><harmony data-playtab-string="3" data-playtab-strings="0,2,2,1,-1" data-playtab-first-fret="2"><root><root-step>G</root-step></root><kind text=" min">major</kind><offset>240</offset></harmony>
        <note><pitch><step>G</step><octave>3</octave></pitch><duration>960</duration><staff>2</staff><notations><technical><string>1</string><fret>0</fret><other-technical>TEF fingering code 6</other-technical></technical></notations></note>
        <note><chord/><pitch><step>D</step><octave>3</octave></pitch><duration>960</duration><staff>2</staff><notations><technical><string>2</string><fret>0</fret></technical></notations></note>
        </measure></part></score-partwise>
      XML
    )
    assert_equal [ [ 0, 0 ], [ 0, 1 ] ], chord_model.notes.map { |note| [ note[:position], note[:string] ] }
    assert_equal [ [ 64, "Verse" ] ], chord_model.texts.map { |text| [ text[:position], text[:text] ] }
    assert_equal [ [ 64, "G min" ] ], chord_model.chords.map { |chord| [ chord[:position], chord[:name] ] }
    assert_equal [ 4 ], chord_model.texts.map { |text| text[:string] }
    assert_equal [ [ 3, [ 0, 2, 2, 1, -1 ], 2 ] ], chord_model.chords.map { |chord| [ chord[:string], chord[:strings], chord[:first_fret] ] }
    assert_equal 6, chord_model.notes.first[:annotation]

    tef2_chord = Tef2::FullParser.parse(Tef2::Exporter::LegacyWriter.build(chord_model))[:chords].first
    tef3_bytes = Tef2::Exporter::TableditWriter.build(chord_model)
    tef3_chord = Tef2::TableditV3Parser.parse(tef3_bytes)[:chords].first
    assert_equal [ 0x10, 0x00, 0x01, 0x03 ], tef3_bytes.byteslice(0, 4).bytes
    assert_equal 0x00A2, tef3_bytes.byteslice(4, 2).unpack1("v")
    assert_equal 0x0301, tef3_bytes.byteslice(0x1C, 2).unpack1("v")
    assert_equal 0x100, tef3_bytes.byteslice(0x40, 4).unpack1("V")
    lyrics_offset = tef3_bytes.byteslice(0x4C, 4).unpack1("V")
    text_block_offset = tef3_bytes.byteslice(0x50, 4).unpack1("V")
    assert_equal 1, tef3_bytes.byteslice(lyrics_offset, 2).unpack1("v")
    assert_equal [ 1, 0, 0 ], tef3_bytes.byteslice(text_block_offset, 3).bytes
    assert_equal text_block_offset + 3, tef3_bytes.byteslice(0x54, 4).unpack1("V")
    assert_equal 12, tef3_bytes.byteslice(tef3_bytes.byteslice(0x5C, 4).unpack1("V"), 2).unpack1("v")
    assert_equal 36, tef3_bytes.byteslice(tef3_bytes.byteslice(0x58, 4).unpack1("V"), 2).unpack1("v")
    assert_equal [ 0, 2, 2, 1, -1 ], tef2_chord[:strings]
    assert_equal [ 0, 2, 2, 1, -1 ], tef3_chord[:strings]
    assert_equal 2, tef3_chord[:first_fret]
  end

  test "round trips TEF3 tuplets, grace notes, ties and thumb fingering" do
    model = Tef2::Exporter::Model.new(
      title: "Tuplets", tempo: 120, tuning: [ 62, 59, 55, 50, 67 ],
      measures: [ { numerator: 3, denominator: 4 }, { numerator: 4, denominator: 4 } ],
      notes: [ { measure: 1, position: 0, duration: 256, string: 0, fret: 4, effect1: 1, effect2: 0, effect3: 0, annotation: 6, fingering: "T", tie: true, tuplet: true, grace: true },
               { measure: 1, position: 256, duration: 256, string: 0, fret: 4, effect1: 0, effect2: 0, effect3: 0, dynamic: 5 } ],
      texts: [], chords: [], lyrics: nil, warnings: []
    )
    result = Tef2::Exporter.export({ "version" => 1, "title" => "x", "tempo" => 120, "tuning" => [ 62, 59, 55, 50, 67 ], "measures" => [ { "beats" => Array.new(4) { { "duration" => 4, "notes" => [ { "string" => 1, "fret" => 0 } ] } } } ] }, version: "tef3")
    parsed = Tef2::TableditV3Parser.parse(result[:bytes])
    assert_equal false, parsed[:notes].first[:tuplet]

    bytes = Tef2::Exporter::TableditWriter.build(model)
    assert_equal [ 4, 0, 4, 10 ], bytes.byteslice(0xCA, 4).bytes
    note, continuation = Tef2::TableditV3Parser.parse(bytes)[:notes]
    assert_equal [ "T" ], note[:fingerings]
    assert note[:grace]
    assert note[:tie]
    assert note[:tuplet]
    # TablEdit marks the second note of a tie with the dynamic value 7.
    assert continuation[:tied_from_previous]
    assert_nil continuation[:dynamic]
    refute continuation[:tie]
  end

  test "keeps a TablEdit tie between different frets without a MusicXML tie" do
    notes = [ { measure: 0, position: 0, duration: 256, string: 1, fret: 0, tie: true },
              { measure: 0, position: 256, duration: 256, string: 1, fret: 8 } ].map do |note|
      { effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Ties", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    musicxml = Tef2.convert(Tef2::Exporter::TableditWriter.build(source))[:musicxml]
    tab = Nokogiri::XML(musicxml).xpath("//note[staff='2']")
    # A tie joins equal pitches; B3 to G4 is not one, so keep TablEdit's mark as metadata.
    assert_empty Nokogiri::XML(musicxml).xpath("//tie | //tied")
    assert_includes tab[1].xpath(".//other-technical").map(&:text), "TEF tied from previous"

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Ties", "source" => musicxml }, version: "tef3")
    first, second = Tef2::TableditV3Parser.parse(exported[:bytes])[:notes]
    assert first[:tie]
    assert second[:tied_from_previous]
  end

  test "reads a tied note that pulls off as a silent left-hand pluck" do
    # 0, then a 2 "tied" from it (not struck), pulling off to 0.
    notes = [ { position: 0, fret: 0, tie: true }, { position: 256, fret: 2, effect1: 2 }, { position: 512, fret: 0 } ].map do |note|
      { measure: 0, duration: 256, string: 1, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Pluck", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    musicxml = Tef2.convert(Tef2::Exporter::TableditWriter.build(source))[:musicxml]
    tab = Nokogiri::XML(musicxml).xpath("//note[staff='2' and not(rest)]")
    assert_equal [ [], [ "Playtab silent", "TEF tied from previous" ], [] ], tab.map { |note| note.xpath(".//other-technical").map(&:text).sort }
    assert_equal "start", tab[1].at_xpath(".//pull-off")["type"]

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Pluck", "source" => musicxml }, version: "tef3")
    refute_includes exported[:warnings], "Some MusicXML techniques are not represented in the selected TEF export."
    parsed = Tef2::TableditV3Parser.parse(exported[:bytes])[:notes]
    assert_equal [ true, false, false ], parsed.map { |note| note[:tie] }
    assert_equal [ 0, 2, 0 ], parsed.map { |note| note[:effect1] }
  end

  test "keeps a tie on a string's first note and ignores TablEdit's other byte 8 flags" do
    notes = [ { position: 0, fret: 2, effect1: 2, tied_from_previous: true }, { position: 256, fret: 0 }, { position: 512, fret: 0 }, { position: 768, fret: 2 } ].map do |note|
      { measure: 0, duration: 256, string: 1, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "First", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    bytes = Tef2::Exporter::TableditWriter.build(source).bytes
    # TablEdit sets byte 8 to 0x22 on some notes; only Playtab's old value 2 meant a tie.
    third = Tef2::Exporter::TableditWriter.note_record(notes[2])
    at = bytes.each_cons(8).each_with_index.select { |window, _| window == third }.map(&:last).last
    bytes[at + 7] = 0x22
    parsed = Tef2::TableditV3Parser.parse(bytes.pack("C*"))[:notes]
    assert_equal [ true, false, false, false ], parsed.map { |note| note[:tied_from_previous] }
    assert_equal [ false, false, false, false ], parsed.map { |note| note[:tie] }

    musicxml = Tef2.convert(bytes.pack("C*"))[:musicxml]
    assert_equal [ "Playtab silent", "TEF tied from previous" ], Nokogiri::XML(musicxml).xpath("//note[staff='2'][1]//other-technical").map(&:text).sort
    exported = Tef2::Exporter.export({ "version" => 2, "title" => "First", "source" => musicxml }, version: "tef3")
    assert_equal [ true, false, false, false ], Tef2::TableditV3Parser.parse(exported[:bytes])[:notes].map { |note| note[:tied_from_previous] }
  end

  test "reads a bend tied to a higher fret as the bend held at that fret" do
    # 10 bent, tied to 11: a half-step bend held; then a plain whole-step bend.
    notes = [ { position: 0, fret: 10, effect1: 12, tie: true }, { position: 256, fret: 11 }, { position: 512, fret: 7, effect1: 12 } ].map do |note|
      { measure: 0, duration: 256, string: 1, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Bend", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    bytes = Tef2::Exporter::TableditWriter.build(source)
    musicxml = Tef2.convert(bytes)[:musicxml]
    tab = Nokogiri::XML(musicxml).xpath("//note[staff='2' and not(rest)]")
    assert_equal [ "1", nil, "2" ], tab.map { |note| note.at_xpath(".//bend-alter")&.text }
    assert_includes tab[1].xpath(".//other-technical").map(&:text), "Playtab silent"

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Bend", "source" => musicxml }, version: "tef3")
    fields = ->(parsed) { parsed[:notes].map { |note| note.values_at(:fret, :effect1, :tie, :tied_from_previous) } }
    assert_equal fields.(Tef2::TableditV3Parser.parse(bytes)), fields.(Tef2::TableditV3Parser.parse(exported[:bytes]))
  end

  test "reads and writes TablEdit 2 grace notes and combination effects" do
    notes = [ { position: 0, fret: 2, grace: true, grace_fret: 0, grace_effect: 1 },
              { position: 256, fret: 12, effect2: 4, effect3: 6 },
              { position: 512, fret: 3, grace: true, grace_fret: 2, grace_effect: 5 } ].map do |note|
      { measure: 0, duration: 256, string: 2, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Graces", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    bytes = Tef2::Exporter::LegacyWriter.build(source)
    fields = %i[fret grace grace_note_fret grace_note_effect effect2 effect3]
    parsed = Tef2::FullParser.parse(bytes)[:notes].sort_by { |note| note[:position] }
    # The fret byte's flag says whether the last byte is a grace note (0x40)
    # or the secondary and combination effects (0x80).
    assert_equal [ [ 2, true, 0, 1, 0, 0 ], [ 12, false, 0, 0, 4, 6 ], [ 3, true, 2, 5, 0, 0 ] ], parsed.map { |note| note.values_at(*fields) }

    document = Nokogiri::XML(Tef2.convert(bytes)[:musicxml])
    tab = document.xpath("//note[staff='2' and not(rest)]")
    assert_equal [ "0", "2", "12", "2", "3" ], tab.map { |note| note.at_xpath(".//fret").text }
    assert_equal [ true, false, false, true, false ], tab.map { |note| note.at_xpath("grace").present? }
    assert tab[2].at_xpath("./notations/technical/harmonic/natural")
    assert_equal "yes", tab[2].at_xpath("notehead")["parentheses"]

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Graces", "source" => document.to_xml }, version: "tef2")
    back = Tef2::FullParser.parse(exported[:bytes])[:notes].sort_by { |note| note[:position] }
    assert_equal parsed.map { |note| note.values_at(:fret, :grace, :grace_note_fret, :grace_note_effect) }, back.map { |note| note.values_at(:fret, :grace, :grace_note_fret, :grace_note_effect) }
  end

  test "leaves every note tied from another fret silent except a slide's arrival" do
    # 2 tied to 4 (never struck), a slide 2 to 5 with 5 tied, and a bend and
    # release 7 tied to 9.
    notes = [ { position: 0, fret: 2, tie: true }, { position: 128, fret: 4 },
              { position: 256, fret: 2, effect1: 3, tie: true }, { position: 384, fret: 5 },
              { position: 512, fret: 7, effect1: 13, tie: true }, { position: 640, fret: 9 } ].map do |note|
      { measure: 0, duration: 128, string: 2, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Ties", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    bytes = Tef2::Exporter::TableditWriter.build(source)
    musicxml = Tef2.convert(bytes)[:musicxml]
    tab = Nokogiri::XML(musicxml).xpath("//note[staff='2' and not(rest)]")
    silent = tab.map { |note| note.xpath(".//other-technical").map(&:text).include?("Playtab silent") }
    assert_equal [ false, true, false, false, false, true ], silent
    assert_equal "2", tab[4].at_xpath(".//bend/bend-alter").text
    assert tab[4].at_xpath(".//bend/release")

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Ties", "source" => musicxml }, version: "tef3")
    fields = ->(parsed) { parsed[:notes].map { |note| note.values_at(:fret, :effect1, :tie, :tied_from_previous) } }
    assert_equal fields.(Tef2::TableditV3Parser.parse(bytes)), fields.(Tef2::TableditV3Parser.parse(exported[:bytes]))
  end

  test "joins a pull-off across voices when its note fits the other voice" do
    # A thumb (voice 2) 2 pulls off to a voice 1 0 on string 3; later a voice
    # 2 pull-off whose 0 overlaps a voice 2 note cannot move.
    notes = [ { position: 0, string: 2, fret: 2, voice: 2, effect1: 2 }, { position: 128, string: 2, fret: 0, voice: 1 },
              { position: 512, string: 2, fret: 2, voice: 2, effect1: 2 }, { position: 640, string: 2, fret: 0, voice: 1 },
              { position: 640, string: 0, fret: 0, voice: 2 } ].map do |note|
      { measure: 0, duration: 128, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Voices", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    bytes = Tef2::Exporter::TableditWriter.build(source)
    musicxml = Tef2.convert(bytes)[:musicxml]
    tab = Nokogiri::XML(musicxml).xpath("//note[staff='2' and not(rest)]")
    third = tab.select { |note| note.at_xpath(".//string").text == "3" }
    assert_equal %w[start stop], third.first(2).map { |note| note.at_xpath(".//pull-off")&.[]("type") }
    assert_equal [ "2", "2" ], third.first(2).map { |note| note.at_xpath("voice").text }
    assert_includes third[1].xpath(".//other-technical").map(&:text), "TEF voice 1"
    assert_nil third[3].at_xpath(".//pull-off")

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Voices", "source" => musicxml }, version: "tef3")
    fields = ->(parsed) { parsed[:notes].map { |note| note.values_at(:position, :string, :voice, :effect1) }.sort }
    assert_equal fields.(Tef2::TableditV3Parser.parse(bytes)), fields.(Tef2::TableditV3Parser.parse(exported[:bytes]))
  end

  test "draws slurred and sliding grace notes and exports only their grace effect" do
    notes = [ { position: 0, fret: 2, grace_fret: 0, grace_effect: 1 },
              { position: 256, fret: 0, grace_fret: 2, grace_effect: 1 },
              { position: 512, fret: 4, grace_fret: 2, grace_effect: 2 },
              { position: 768, fret: 2, grace_fret: 2, grace_effect: 1 },
              { position: 1024, fret: 3, grace_fret: 2, grace_effect: 3 },
              { position: 1280, fret: 3, grace_fret: 5, grace_effect: 1, voice: 2 } ].map do |note|
      { measure: 0, duration: 256, string: 2, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: true }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Graces", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 6, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    bytes = Tef2::Exporter::TableditWriter.build(source)
    musicxml = Tef2.convert(bytes)[:musicxml]
    tab = Nokogiri::XML(musicxml).xpath("//note[staff='2' and not(rest)]")
    marks = ->(note) { note.xpath("./notations/slide | ./notations/technical/hammer-on | ./notations/technical/pull-off").map { |mark| "#{mark.name} #{mark['type']}" } }
    # Effect 1 slurs the grace into its note by the frets, effect 2 slides
    # into it; a same-fret slur and a bracket (effect 3) are not drawn. A
    # grace is written in its note's voice.
    assert_equal [ [ "hammer-on start" ], [ "hammer-on stop" ], [ "pull-off start" ], [ "pull-off stop" ], [ "slide start" ], [ "slide stop" ], [], [], [], [],
                   [ "pull-off start" ], [ "pull-off stop" ] ], tab.map(&marks)
    assert_equal [ "2", "2" ], tab.to_a.last(2).map { |note| note.at_xpath("voice").text }

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Graces", "source" => musicxml }, version: "tef3")
    fields = ->(parsed) { parsed[:notes].sort_by { |note| note[:position] }.map { |note| note.values_at(:fret, :effect1, :voice, :grace, :grace_note_fret, :grace_note_effect) } }
    assert_equal fields.(Tef2::TableditV3Parser.parse(bytes)), fields.(Tef2::TableditV3Parser.parse(exported[:bytes]))
  end

  test "exports slides written as notations and as older technical marks" do
    notes = [ { position: 0, fret: 2, effect1: 3 }, { position: 256, fret: 5 } ].map do |note|
      { measure: 0, duration: 256, string: 2, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Slide", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    document = Nokogiri::XML(Tef2.convert(Tef2::Exporter::TableditWriter.build(source))[:musicxml])
    assert_equal %w[start stop], document.xpath("//note[staff='2']/notations/slide").map { |slide| slide["type"] }
    older = document.dup
    older.xpath("//notations/slide").each { |slide| slide.parent.at_xpath("./technical").add_child(slide) }
    [ document, older ].each do |xml|
      exported = Tef2::Exporter.export({ "version" => 2, "title" => "Slide", "source" => xml.to_xml }, version: "tef3")
      assert_equal [ 3, 0 ], Tef2::TableditV3Parser.parse(exported[:bytes])[:notes].map { |note| note[:effect1] }
    end
  end

  test "exports every instrument of a band arrangement in TablEdit's order" do
    note = ->(string, fret, position) { { measure: 0, position: position, duration: 256, string: string, fret: fret, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } }
    guitar = { name: "Guitar", strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ], capo: 0, midi_voice: 25, midi_bank: 0, notes: [ note.(4, 3, 0), note.(5, 0, 256) ] }
    # TablEdit lists the guitar first: its strings come before the banjo's.
    source = Tef2::Exporter::Model.new(title: "Band", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ note.(0, 2, 0), note.(1, 0, 512) ], texts: [], chords: [], lyrics: nil, warnings: [], instrument: {},
      other_parts: [ guitar ], instrument_order: [ 1, 0 ])
    bytes = Tef2::Exporter::TableditWriter.build(source)
    parsed = Tef2::TableditV3Parser.parse(bytes)
    assert_equal [ [ 0, 2 ], [ 1, 0 ] ], parsed[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) }
    assert_equal [ [ "Guitar", 6, 0, [ [ 4, 3 ], [ 5, 0 ] ] ] ],
      parsed[:other_parts].map { |part| [ part[:name], part[:strings], part[:instrument_index], part[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) } ] }

    musicxml = Tef2.convert(bytes)[:musicxml]
    # The banjo instrument had no name of its own, so it was written with
    # the title; beside other parts the file's name is kept.
    assert_equal %w[Band Guitar], Nokogiri::XML(musicxml).xpath("//score-part/part-name").map(&:text)
    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Band", "source" => musicxml }, version: "tef3")
    back = Tef2::TableditV3Parser.parse(exported[:bytes])
    fields = ->(result) { [ result[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret, :position) }, result[:instrument_index],
      result[:other_parts].map { |part| [ part[:name], part[:tuning], part[:instrument_index], part[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret, :position) } ] } ] }
    assert_equal fields.(parsed), fields.(back)
    # Without TablEdit's order (parts moved in Playtab), instruments follow
    # the order of the parts: here the guitar before the banjo.
    moved = Nokogiri::XML(musicxml)
    moved.at_xpath("//miscellaneous-field[@name='playtab-tef-instrument-order']")&.remove
    moved.at_xpath("//part[@id='P1']").add_previous_sibling(moved.at_xpath("//part[@id='P2']"))
    guitar_first = Tef2::TableditV3Parser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Band", "source" => moved.to_xml }, version: "tef3")[:bytes])
    assert_equal [ 1, [ 0 ] ], [ guitar_first[:instrument_index], guitar_first[:other_parts].map { |other| other[:instrument_index] } ]
    # A part renamed and given another sound in Playtab keeps both.
    renamed = musicxml.sub("<part-name>Band</part-name>", "<part-name>Lead banjo</part-name>").sub(%r{(<score-part id="P1">.*?<midi-program>)\d+}m, "\\123")
    lead = Tef2::TableditV3Parser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Band", "source" => renamed }, version: "tef3")[:bytes])[:track_data].first
    assert_equal [ "Lead banjo", 22 ], lead.values_at(:name, :midi_voice)
    # TEF2 holds every part too, in TablEdit's order.
    tef2 = Tef2::FullParser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Band", "source" => musicxml }, version: "tef2")[:bytes])
    assert_equal [ [ 0, 2 ], [ 1, 0 ] ], tef2[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) }
    assert_equal [ [ "Guitar", [ 64, 59, 55, 50, 45, 40 ], 0, [ [ 4, 3 ], [ 5, 0 ] ] ] ],
      tef2[:other_parts].map { |part| [ part[:name], part[:tuning], part[:instrument_index], part[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) } ] }
  end

  test "writes every part to TEF2 as TablEdit tracks, with a drum kit and a shared text table" do
    note = ->(string, fret, position) { { measure: 0, position: position, duration: 256, string: string, fret: fret, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } }
    guitar = { name: "Rhythm guitar two", strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ], capo: 0, midi_voice: 25, midi_bank: 0, notes: [ note.(5, 3, 0) ] }
    kit = { name: "Drums", strings: 3, tuning: [ 54, 50, 48 ], capo: 0, midi_voice: 0, midi_bank: 0, percussion: true, notes: [ note.(2, 0, 256) ] }
    # 300 texts, but only two different ones.
    texts = Array.new(300) { |index| { measure: 0, position: index % 4 * 256, string: 0, text: index.even? ? "G" : "D7" } }
    source = Tef2::Exporter::Model.new(title: "Band", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ note.(0, 2, 0) ], texts: texts, chords: [], lyrics: nil, warnings: [], instrument: { midi_voice: 105 }, other_parts: [ guitar, kit ])
    parsed = Tef2::FullParser.parse(Tef2::Exporter::LegacyWriter.build(source))
    assert_equal [ [ 0, 2 ] ], parsed[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) }
    # Names use all 16 bytes; the kit keeps its lines, read an octave down.
    assert_equal [ [ "Rhythm guitar tw", false, [ 64, 59, 55, 50, 45, 40 ], [ [ 5, 3 ] ] ], [ "Drums", true, [ 42, 38, 36 ], [ [ 2, 0 ] ] ] ],
      parsed[:other_parts].map { |part| [ part[:name], part[:percussion], part[:tuning], part[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) } ] }
    assert_equal %w[D7 G], parsed[:texts].map { |text| text[:text] }.uniq.sort
  end

  test "keeps a TEF2 note's dynamic, annotation, flagged effects and own chord duration through TEF2" do
    note = ->(index, string, fret, extra = {}) do
      { index: index, component_index: index, measure: 0, position: 0, string: string, fret: fret, technique: 0, effect1: 0, effect2: 0, effect3: 0,
        tef2_duration: 256, duration_code: 6, dynamic: 2, is_chord: index.positive?, voice: 1 }.merge(extra)
    end
    notes = [
      note.(0, 0, 2, dynamic: 4, annotation: 18),
      # A chord member written as an eighth in a quarter-note chord.
      note.(1, 1, 3, duration_code: 9, effect1: 5),
      note.(2, 2, 0, effect1: 48, effect2: 4)
    ]
    parsed = { measures: 1, annotations: { 0 => 18 }, texts: [], chords: [], lyrics_text: "", strings: 5, tempo: 120,
      time_signature: { numerator: 4, denominator: 4 }, tuning: [ 62, 59, 55, 50, 67 ], notes: notes }
    musicxml = Tef2::FullMusicxmlBuilder.build(parsed)
    back = Tef2::FullParser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Fields", "source" => musicxml }, version: "tef2")[:bytes])
    fields = %i[string fret dynamic annotation duration_code effect1 effect2]
    assert_equal notes.map { |item| item.slice(*fields).merge(annotation: item[:annotation]) }, back[:notes].sort_by { |item| item[:string] }.map { |item| item.slice(*fields) }
  end

  test "writes tempo changes to TEF2, several at one moment on different strings" do
    note = ->(string, fret, position) { { measure: 0, position: position, duration: 256, string: string, fret: fret, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } }
    changes = [ { measure: 0, position: 512, string: 0, tempo: 118, duration: 0 }, { measure: 0, position: 512, string: 0, tempo: 120, duration: 0 },
                { measure: 1, position: 0, string: 0, tempo: 300, duration: 4 } ]
    source = Tef2::Exporter::Model.new(title: "Tempo", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: Array.new(2) { { numerator: 4, denominator: 4 } },
      notes: [ note.(0, 2, 0) ], texts: [], chords: [], lyrics: nil, warnings: [], instrument: {}, tempo_changes: changes)
    parsed = Tef2::FullParser.parse(Tef2::Exporter::LegacyWriter.build(source))
    assert_equal [ [ 0, 512, 118 ], [ 0, 512, 120 ], [ 1, 0, 300 ] ], parsed[:tempo_changes].map { |change| change.values_at(:measure, :position, :tempo) }.sort
  end

  test "writes scores longer than 256 measures to TEF2 and TEF3" do
    note = ->(measure) { { measure: measure, position: 0, duration: 256, string: measure % 5, fret: measure % 7, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } }
    source = Tef2::Exporter::Model.new(title: "Long", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: Array.new(300) { { numerator: 4, denominator: 4 } },
      notes: (0...300).map(&note), texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    written = (0...300).map { |measure| [ measure, measure % 5, measure % 7 ] }

    # TEF2 positions wrap past 65,536 units; TEF3 counts measures in two bytes.
    tef2 = Tef2::FullParser.parse(Tef2::Exporter::LegacyWriter.build(source))
    tef3 = Tef2::TableditV3Parser.parse(Tef2::Exporter::TableditWriter.build(source))
    [ tef2, tef3 ].each do |parsed|
      assert_equal 300, parsed[:measures]
      assert_equal written, parsed[:notes].map { |parsed_note| parsed_note.values_at(:measure, :string, :fret) }
    end
  end

  test "keeps a TEF2 file's playing order, repeat signs and marks until its repeats are edited" do
    note = ->(measure, string, fret) { { measure: measure, position: 0, duration: 256, string: string, fret: fret, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } }
    # A playing order repeat signs cannot show (1-2 twice, then 1-4), a
    # forward repeat sign, and a fingering mark on a string with no note.
    marks = [ { measure: 0, position: 0, string: 1, bytes: [ 94, 1, 64, 1 ] }, { measure: 2, position: 512, string: 3, bytes: [ 62, 0, 0, 6 ] } ]
    source = Tef2::Exporter::Model.new(title: "Order", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: Array.new(4) { { numerator: 4, denominator: 4 } },
      notes: (0..3).map { |measure| note.(measure, 0, measure) }, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {},
      reading_list: [ [ 1, 2 ], [ 1, 2 ], [ 1, 4 ] ], tef2_marks: marks, repeats_kept: true)
    original = Tef2::FullParser.parse(Tef2::Exporter::LegacyWriter.build(source))
    musicxml = Tef2.convert(Tef2::Exporter::LegacyWriter.build(source))[:musicxml]
    back = Tef2::FullParser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Order", "source" => musicxml }, version: "tef2")[:bytes])
    order = ->(parsed) { parsed[:repeats].map { |repeat| repeat.values_at(:start, :length) } }
    marked = ->(parsed) { parsed[:tef2_marks].map { |mark| mark.values_at(:measure, :bytes) } }
    assert_equal [ [ 1, 2 ], [ 1, 2 ], [ 1, 4 ] ], order.(back)
    assert_equal marked.(original), marked.(back)
    # Editing the repeats (now measures 1-2 played twice) writes what the
    # score shows and drops the old repeat signs; other marks stay.
    edited = Nokogiri::XML(musicxml)
    edited.xpath("//barline[repeat or ending]").each(&:remove)
    edited.xpath("//measure[1]").each { |measure| measure.add_child('<barline location="left"><repeat direction="forward"/></barline>') }
    edited.xpath("//measure[2]").each { |measure| measure.add_child('<barline location="right"><repeat direction="backward"/></barline>') }
    after = Tef2::FullParser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Order", "source" => edited.to_xml }, version: "tef2")[:bytes])
    assert_equal [ [ 1, 2 ], [ 1, 4 ] ], order.(after)
    assert_equal [ [ 2, [ 62, 0, 0, 6 ] ] ], marked.(after)
    # A measure more, repeats unchanged: the measures are renumbered, so the
    # old order is not written.
    longer = Nokogiri::XML(musicxml)
    longer.xpath("//part").each { |part| part.add_child(part.at_xpath("measure[4]").dup) }
    grown = Tef2::FullParser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Order", "source" => longer.to_xml }, version: "tef2")[:bytes])
    assert_not_equal [ [ 1, 2 ], [ 1, 2 ], [ 1, 4 ] ], order.(grown)
  end

  test "reads a five-line drum kit listed before the banjo as drums, not as the banjo" do
    note = ->(string, fret, position) { { measure: 0, position: position, duration: 256, string: string, fret: fret, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } }
    kit = { name: "Standard Set", strings: 5, tuning: [ 61, 54, 53, 49, 44 ], capo: 0, midi_voice: 0, midi_bank: 0, percussion: true, notes: [ note.(4, 3, 0) ] }
    source = Tef2::Exporter::Model.new(title: "Kit first", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ note.(0, 2, 0) ], texts: [], chords: [], lyrics: nil, warnings: [], instrument: {}, other_parts: [ kit ], instrument_order: [ 1, 0 ])
    parsed = Tef2::TableditV3Parser.parse(Tef2::Exporter::TableditWriter.build(source))
    assert_equal [ [ 0, 2 ] ], parsed[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) }
    assert_equal [ [ true, 0, [ 49, 42, 41, 37, 32 ] ] ], parsed[:other_parts].map { |part| [ part[:percussion], part[:instrument_index], part[:tuning] ] }
    # The bass drum: lane 5 (TablEdit 44) at fret 3, an octave down.
    musicxml = Nokogiri::XML(Tef2.convert(Tef2::Exporter::TableditWriter.build(source))[:musicxml])
    assert_equal "10", musicxml.at_xpath("//score-part[part-name='Standard Set']//midi-channel").text
  end

  test "imports and exports a file with no five-string banjo, whose first instrument is the main part" do
    note = ->(string, fret, position) { { measure: 0, position: position, duration: 256, string: string, fret: fret, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } }
    # A tenor banjo tab: four strings, C G D A.
    source = Tef2::Exporter::Model.new(title: "Tenor", tempo: 100, tuning: [ 69, 62, 55, 48 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ note.(0, 2, 0), note.(3, 5, 256) ], texts: [], chords: [], lyrics: nil, warnings: [], instrument: { midi_voice: 105 })
    bytes = Tef2::Exporter::TableditWriter.build(source)
    parsed = Tef2::TableditV3Parser.parse(bytes)
    assert_equal [ 4, true ], parsed.values_at(:strings, :no_banjo)
    document = Nokogiri::XML(Tef2.convert(bytes)[:musicxml])
    assert_equal "4", document.at_xpath("//part[@id='P1']//staff-lines").text
    assert_equal [ "2", "5" ], document.xpath("//note[staff='2' and not(rest)]//fret").map(&:text)

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Tenor", "source" => document.to_xml }, version: "tef3")
    assert_equal parsed[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret, :position) },
      Tef2::TableditV3Parser.parse(exported[:bytes])[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret, :position) }
    # TEF2 holds a tenor banjo as it does a banjo.
    tef2 = Tef2::FullParser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Tenor", "source" => document.to_xml }, version: "tef2")[:bytes])
    assert_equal [ 4, [ 69, 62, 55, 48 ], [ [ 0, 2 ], [ 3, 5 ] ] ], [ tef2[:strings], tef2[:tuning], tef2[:notes].map { |parsed_note| parsed_note.values_at(:string, :fret) } ]
  end

  test "exports a band score from another program, finding the banjo part" do
    # A voice part with no tablature, the banjo (notation and tab staves)
    # and a bass tab, as MuseScore exports them.
    source = Rails.root.join("tests/fixtures/other-program-band.musicxml").read
    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Band", "source" => source }, version: "tef3")
    parsed = Tef2::TableditV3Parser.parse(exported[:bytes])
    assert_equal [ [ 0, 0 ], [ 1, 0 ], [ 0, 0 ], [ 1, 0 ] ], parsed[:notes].map { |note| note.values_at(:string, :fret) }
    assert_equal [ [ "Bass", 4, [ [ 0, 0 ], [ 1, 0 ] ] ] ], parsed[:other_parts].map { |part| [ part[:name], part[:strings], part[:notes].map { |note| note.values_at(:string, :fret) } ] }
    assert_includes exported[:warnings], "1 other part is not tablature with the banjo part's measures and is not exported."
  end

  test "keeps each chord note's own length for TEF export" do
    notes = [ { string: 0, duration: 1024 }, { string: 1, duration: 128 }, { string: 2, duration: 256 } ].map do |note|
      { measure: 0, position: 0, fret: 0, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Chord", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    original = Tef2::TableditV3Parser.parse(Tef2::Exporter::TableditWriter.build(source))[:notes]
    musicxml = Tef2.convert(Tef2::Exporter::TableditWriter.build(source))[:musicxml]
    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Chord", "source" => musicxml }, version: "tef3")
    back = Tef2::TableditV3Parser.parse(exported[:bytes])[:notes]
    assert_equal original.map { |note| note[:duration_code] }.sort, back.map { |note| note[:duration_code] }.sort
    assert_equal 3, back.map { |note| note[:duration_code] }.uniq.length
  end

  test "keeps a dotted whole note's length for TEF export" do
    notes = [ { measure: 0, position: 0, duration: 1536, string: 1, fret: 0, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } ]
    source = Tef2::Exporter::Model.new(title: "Long", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 6, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    original = Tef2::TableditV3Parser.parse(Tef2::Exporter::TableditWriter.build(source))[:notes]
    assert_equal [ [ 31, 1536 ] ], original.map { |note| note.values_at(:duration_code, :tef2_duration) }

    musicxml = Tef2.convert(Tef2::Exporter::TableditWriter.build(source))[:musicxml]
    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Long", "source" => musicxml }, version: "tef3")
    assert_equal [ 31 ], Tef2::TableditV3Parser.parse(exported[:bytes])[:notes].map { |note| note[:duration_code] }
  end

  test "keeps hammer-on marks that cannot be drawn for TEF export" do
    notes = [ { measure: 0, position: 0, string: 1, fret: 0, effect1: 1 },
              { measure: 5, position: 0, string: 1, fret: 2, effect1: 1 },
              { measure: 5, position: 256, string: 1, fret: 2 } ].map do |note|
      { duration: 256, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Legato", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: Array.new(6) { { numerator: 4, denominator: 4 } },
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    musicxml = Tef2.convert(Tef2::Exporter::TableditWriter.build(source))[:musicxml]
    # The next note is five bars on, then at the same fret: neither can be a
    # drawn hammer-on, but TablEdit's mark survives as metadata.
    assert_empty Nokogiri::XML(musicxml).xpath("//hammer-on | //pull-off")
    assert_equal 2, Nokogiri::XML(musicxml).xpath("//note[staff='2']//other-technical[.='TEF legato 1']").length

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Legato", "source" => musicxml }, version: "tef3")
    assert_equal [ 1, 1, 0 ], Tef2::TableditV3Parser.parse(exported[:bytes])[:notes].map { |note| note[:effect1] }
  end

  test "writes a drawn secondary hammer-on or pull-off back to its own field" do
    notes = [ { position: 0, fret: 2, effect3: 2 }, { position: 128, fret: 0 },
              { position: 256, fret: 0, effect1: 1, effect3: 1 }, { position: 384, fret: 2 },
              { position: 512, fret: 2, effect1: 1 }, { position: 640, fret: 4 } ].map do |note|
      { measure: 0, string: 1, duration: 128, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Legato", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    musicxml = Tef2.convert(Tef2::Exporter::TableditWriter.build(source))[:musicxml]
    # Each legato is drawn, whichever field TablEdit stored it in.
    assert_equal 2, Nokogiri::XML(musicxml).xpath("//note[staff='2']//hammer-on[@type='start']").length
    assert_equal 1, Nokogiri::XML(musicxml).xpath("//note[staff='2']//pull-off[@type='start']").length

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Legato", "source" => musicxml }, version: "tef3")
    back = Tef2::TableditV3Parser.parse(exported[:bytes])[:notes].sort_by { |note| note[:position] }
    assert_equal [ 0, 0, 1, 0, 1, 0 ], back.map { |note| note[:effect1] }
    assert_equal [ 2, 0, 1, 0, 0, 0 ], back.map { |note| note[:effect3] }
  end

  test "keeps a slide with nothing to slide to and a harmonic marked twice for TEF export" do
    notes = [ { position: 0, string: 1, fret: 2, effect1: 3 },
              { position: 0, string: 3, fret: 12, effect1: 6, effect3: 6 },
              { position: 256, string: 3, fret: 12, effect3: 6 } ].map do |note|
      { measure: 0, duration: 256, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(title: "Effects", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {})
    bytes = Tef2::Exporter::TableditWriter.build(source)
    musicxml = Tef2.convert(bytes)[:musicxml]
    # The slide is the string's last note, so it cannot be drawn.
    assert_empty Nokogiri::XML(musicxml).xpath("//slide")
    assert_equal 1, Nokogiri::XML(musicxml).xpath("//note[staff='2']//other-technical[.='TEF slide']").length

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Effects", "source" => musicxml }, version: "tef3")
    fields = ->(parsed) { parsed[:notes].map { |note| note.values_at(:string, :effect1, :effect3) }.sort }
    assert_equal fields.(Tef2::TableditV3Parser.parse(bytes)), fields.(Tef2::TableditV3Parser.parse(exported[:bytes]))
  end

  test "reads and writes back TablEdit strokes and fingerings placed in the notation" do
    notes = [
      { string: 0, fret: 0, stroke: 1 },
      { string: 0, fret: 0, stroke: 2 },
      { string: 0, fret: 0, stroke: 3 },
      { string: 0, fret: 0, stroke: 4 },
      { string: 0, fret: 2, stroke: 7, left_finger: 2, notation_fingering_placement: 4 },
      { string: 0, fret: 0, stroke: 7, notation_fingering_placement: 2 },
      { string: 0, fret: 0, right_hand: "T" }
    ].each_with_index.map do |note, index|
      { measure: 0, position: index * 64, duration: 64, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, tie: false, grace: false, stroke: 0 }.merge(note)
    end
    source = Tef2::Exporter::Model.new(
      title: "Strokes", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], instrument: {}
    )
    bytes = Tef2::Exporter::TableditWriter.build(source)
    parsed = Tef2::TableditV3Parser.parse(bytes)[:notes]
    assert_equal [ 1, 2, 3, 4, 7, 7, 0 ], parsed.map { |note| note[:stroke] }
    # With stroke 7 the right-hand part is the placement, not a finger.
    assert_equal [ [], [], [], [], [ 2 ], [], [ "T" ] ], parsed.map { |note| note[:fingerings] }
    assert_equal [ nil, nil, nil, nil, 4, 2, nil ], parsed.map { |note| note[:notation_fingering_placement] }

    musicxml = Tef2.convert(bytes)[:musicxml]
    tab = Nokogiri::XML(musicxml).xpath("//note[staff='2']")
    assert tab[2].at_xpath("./notations/technical/up-bow")
    assert tab[3].at_xpath("./notations/technical/down-bow")
    labels = tab.map { |note| note.xpath(".//other-technical").map(&:text) }
    assert_equal [ "TEF stroke 1" ], labels[0], "the thumb stroke is not a right-hand T"
    assert_includes labels[4], "TEF fingering placement 4"
    assert_equal [ "TEF fingering T" ], labels[6]

    exported = Tef2::TableditV3Parser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Strokes", "source" => musicxml }, version: "tef3")[:bytes])[:notes]
    fields = %i[stroke fingering_combo fingerings notation_fingering_placement]
    assert_equal parsed.map { |note| note.slice(*fields) }, exported.map { |note| note.slice(*fields) }
  end

  test "keeps a text above or below the tablature through import and export" do
    notes = [ { measure: 0, position: 0, duration: 256, string: 0, fret: 0, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false } ]
    texts = [ { measure: 0, position: 0, string: 0, text: "Vocal Backup", below: true }, { measure: 0, position: 512, string: 0, text: "B part variation", below: false } ]
    placements = ->(musicxml) { Nokogiri::XML(musicxml).xpath("//direction[direction-type/words]").map { |direction| [ direction.at_xpath(".//words").text, direction["placement"] ] }.uniq }
    expected = [ [ "Vocal Backup", "below" ], [ "B part variation", "above" ] ]
    { "tef3" => Tef2::Exporter::TableditWriter, "tef2" => Tef2::Exporter::LegacyWriter }.each do |version, writer|
      source = Tef2::Exporter::Model.new(title: "Texts", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
        notes: notes, texts: texts, chords: [], lyrics: nil, warnings: [], instrument: {})
      musicxml = Tef2.convert(writer.build(source))[:musicxml]
      assert_equal expected, placements.(musicxml), version
      exported = Tef2::Exporter.export({ "version" => 2, "title" => "Texts", "source" => musicxml }, version: version)
      assert_equal expected, placements.(Tef2.convert(exported[:bytes])[:musicxml]), version
    end
  end

  test "round trips TEF3 note and instrument fields through import and export" do
    notes = [
      { string: 0, fret: 2, dynamic: 5, stroke: 6, effect2: 4 },
      { string: 1, fret: 3, effect3: 6 },
      { string: 2, fret: 0, effect1: 6, effect3: 12 },
      { string: 3, fret: 5, effect2: 7, grace: true, grace_fret: 3, grace_effect: 2 },
      { string: 4, fret: 7, dynamic: 0 },
      { string: 0, fret: 4, effect1: 11, fingering: "T" },
      { string: 1, fret: 5, effect1: 5, left_finger: 2, right_hand: "I" },
      { string: 2, fret: 1, effect1: 8, effect3: 9 },
      { string: 3, fret: 2, effect3: 5, right_hand: "M" },
      { string: 1, fret: 6, effect2: 3, left_finger: 4, right_hand: "T", voice: 2 },
      { string: 2, fret: 3, left_finger: 0, right_hand: "R" },
      { string: 0, fret: 1, effect1: 14, effect_setting: 0x30 }
    ].each_with_index.map do |note, index|
      { measure: index / 8, position: (index % 8) * 128, duration: 128, effect1: 0, effect2: 0, effect3: 0, dynamic: 2, stroke: 0, tie: false, grace: false }.merge(note)
    end
    source = Tef2::Exporter::Model.new(
      title: "Fields", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: Array.new(2) { { numerator: 4, denominator: 4 } },
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [],
      instrument: { midi_voice: 25, midi_bank: 1, capo: 2, banjo5: 18, clef: 1, middle_c: 3 },
      fingering_marks: [ { measure: 0, position: 128, string: 3, combo: 6 }, { measure: 1, position: 768, string: 1, combo: 3 } ]
    )
    original = Tef2::TableditV3Parser.parse(Tef2::Exporter::TableditWriter.build(source))
    imported = Tef2.convert(Tef2::Exporter::TableditWriter.build(source))
    graces = Nokogiri::XML(imported[:musicxml]).xpath("//note[grace]")
    # Only the tablature grace note carries a string and fret.
    assert_equal [ [ "1", false ], [ "2", true ] ], graces.map { |grace| [ grace.at_xpath("staff").text, grace.at_xpath(".//string").present? ] }.uniq.sort

    result = Tef2::Exporter.export({ "version" => 2, "title" => "Fields", "source" => imported[:musicxml] }, version: "tef3")
    exported = Tef2::TableditV3Parser.parse(result[:bytes])
    fields = %i[string fret dynamic stroke effect1 effect2 effect3 grace grace_note_fret grace_note_effect fingering_combo fingerings tie voice attributes effect_setting]
    assert_equal original[:notes].map { |note| note.slice(*fields) }, exported[:notes].map { |note| note.slice(*fields) }
    instrument = %i[midi_voice midi_bank capo banjo5 clef middle_c output]
    assert_equal original[:track_data].first.slice(*instrument), exported[:track_data].first.slice(*instrument)
    assert_equal({ midi_voice: 25, midi_bank: 1, capo: 2, banjo5: 18, clef: 1, middle_c: 3, output: 0x0710 }, exported[:track_data].first.slice(*instrument))
    # TablEdit's tuning sounds with the capo on; the MusicXML has the open
    # strings under the capo, and the export puts the capo back.
    staff_tuning = Nokogiri::XML(imported[:musicxml]).xpath("//staff-details[@number='2']/staff-tuning").map { |node| node.at_xpath("tuning-step").text + node.at_xpath("tuning-alter").text }
    assert_equal %w[F0 C0 F0 A0 C0], staff_tuning
    assert_equal original[:tuning], exported[:tuning]
    assert_equal [ 5, 6, 4 ], original[:notes].first.values_at(:dynamic, :stroke, :effect2)
    assert_equal [ [ 2, "I" ], [ "M" ], [ 4, "T" ], [ 0, "R" ] ], original[:notes].last(6).map { |note| note[:fingerings] }.values_at(0, 2, 3, 4)
    assert_equal original[:fingering_marks].map { |mark| mark.slice(:measure, :position, :string, :combo) }, exported[:fingering_marks].map { |mark| mark.slice(:measure, :position, :string, :combo) }
    assert_equal 2, original[:fingering_marks].length
    document = Nokogiri::XML(imported[:musicxml])
    tab = document.xpath("//note[staff='2' and not(grace)]")
    assert_equal [ 6, 7, 8, 9 ].map { |index| tab[index].at_xpath("./notations/arpeggiate") ? 1 : 0 }, [ 1, 0, 1, 1 ]
    assert_equal "yes", tab[7].at_xpath("./notehead")["parentheses"], "a combination ghost note"
    assert_includes tab[7].xpath(".//other-technical").map(&:text), "TEF muted"
    assert_equal [ "TEF brush", "TEF fingering I" ], tab[6].xpath(".//other-technical").map(&:text) & [ "TEF brush", "TEF fingering I" ]
    refute original[:notes].first[:tie], "a dynamic above 3 is not a tie"
    refute_includes result[:warnings], "Some MusicXML techniques are not represented in the selected TEF export."
    assert_empty exported[:texts]
  end

  test "says which standard-notation marks the editor writes that TEF does not keep" do
    notation = "TEF export leaves out dynamics, hairpins, slurs, glissandi, octave lines, stem directions and clef changes, which TablEdit does not keep."
    plain = Tef2::Exporter.export(imported_document, version: "tef3")
    refute_includes plain[:warnings], notation

    # A tablature stem that is hidden is not a mark.
    hidden = imported_document.merge("source" => imported_document["source"].sub("<duration>64</duration><staff>2</staff>", "<duration>64</duration><stem>none</stem><staff>2</staff>"))
    refute_includes Tef2::Exporter.export(hidden, version: "tef3")[:warnings], notation

    [ "<direction><direction-type><dynamics><mf/></dynamics></direction-type></direction>",
      '<direction><direction-type><wedge type="crescendo"/></direction-type></direction>',
      '<direction><direction-type><octave-shift type="up" size="8"/></direction-type></direction>' ].each do |direction|
      marked = imported_document.merge("source" => imported_document["source"].sub("<forward>", "#{direction}<forward>"))
      assert_includes Tef2::Exporter.export(marked, version: "tef3")[:warnings], notation, direction
    end
    stem = imported_document.merge("source" => imported_document["source"].sub("<duration>64</duration><staff>2</staff>", "<duration>64</duration><stem>up</stem><staff>2</staff>"))
    assert_includes Tef2::Exporter.export(stem, version: "tef3")[:warnings], notation
    slur = imported_document.merge("source" => imported_document["source"].sub("<notations><technical>", '<notations><slur type="start" number="1"/><technical>'))
    assert_includes Tef2::Exporter.export(slur, version: "tef3")[:warnings], notation
  end

  test "reads the capo element, program and graces from MusicXML that did not come from TEF" do
    grace = '<note><grace slash="yes"/><pitch><step>A</step><octave>3</octave></pitch><voice>1</voice><notations><technical><string>3</string><fret>2</fret></technical></notations></note>'
    after = '<note><grace slash="yes" steal-time-previous="25"/><pitch><step>A</step><octave>3</octave></pitch><voice>1</voice><notations><technical><string>1</string><fret>2</fret></technical></notations></note>'
    main = ->(string, fret, extra = "") { "<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice>#{extra}<notations><technical><string>#{string}</string><fret>#{fret}</fret></technical></notations></note>" }
    source = <<~XML
      <score-partwise><part-list><score-part id="P1"><part-name>Banjo</part-name><score-instrument id="P1-I1"><instrument-name>Banjo</instrument-name></score-instrument><midi-instrument id="P1-I1"><midi-program>26</midi-program></midi-instrument></score-part></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staff-details><capo>3</capo></staff-details></attributes>
      #{grace}#{main.("3", 4)}#{main.("5", 0, '<notehead parentheses="yes">normal</notehead>')}#{main.("1", 0)}#{after}#{main.("2", 1)}</measure></part></score-partwise>
    XML
    result = Tef2::Exporter.export({ "version" => 2, "title" => "Other", "source" => source }, version: "tef3")
    parsed = Tef2::TableditV3Parser.parse(result[:bytes])
    assert_equal [ 3, 25 ], parsed[:track_data].first.values_at(:capo, :midi_voice)
    # Open G under capo 3 is stored as TablEdit keeps it: sounding, a minor third up.
    assert_equal [ 65, 62, 58, 53, 70 ], parsed[:tuning]
    assert_equal [ [ 2, 4, true, 2, 0, 2 ], [ 4, 3, false, 0, 4, 2 ], [ 0, 0, false, 0, 0, 2 ], [ 1, 1, false, 0, 0, 2 ] ],
      parsed[:notes].map { |note| [ note[:string], note[:fret], note[:grace], note[:grace] ? note[:grace_note_fret] : 0, note[:effect2], note[:dynamic] ] }
    assert_includes result[:warnings], "Some grace notes are not represented: TablEdit keeps one grace note before a note on the same string."

    legacy = source.sub("<midi-program>26</midi-program>", "<midi-program>105</midi-program>").sub("<capo>3</capo>", "")
      .sub("<attributes>", "<direction><direction-type><words>Capo 2</words></direction-type></direction><attributes>")
      .sub("</part-list>", '</part-list><identification><miscellaneous><miscellaneous-field name="playtab-fifth-string-capo">9</miscellaneous-field></miscellaneous></identification>')
    result = Tef2::Exporter.export({ "version" => 2, "title" => "Other", "source" => legacy }, version: "tef3")
    parsed = Tef2::TableditV3Parser.parse(result[:bytes])
    # The 5th-string capo at neck fret 9 is TablEdit's 9 - 5 = 4; 5th-string
    # frets are written from that string's nut again.
    assert_equal [ 2, 105, 4 ], parsed[:track_data].first.values_at(:capo, :midi_voice, :banjo5)
    assert_empty parsed[:texts]
    assert_equal 4, parsed[:notes][1][:fret], "5th-string frets are written absolute"
  end

  test "round trips per-measure keys, time signatures, tempo changes and palette marks" do
    signatures = [ { numerator: 3, denominator: 4 }, { numerator: 4, denominator: 4 }, { numerator: 6, denominator: 8 } ]
    notes = signatures.each_index.map { |measure| { measure: measure, position: 0, duration: 256, string: 1, fret: measure, effect1: 0, effect2: 0, effect3: 0, tie: false, grace: false } }
    model = Tef2::Exporter::Model.new(title: "Meters", tempo: 96, tuning: [ 62, 59, 55, 50, 67 ], measures: signatures,
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], keys: [ 3, 3, -2 ])
    musicxml = Tef2.convert(Tef2::Exporter::TableditWriter.build(model))[:musicxml]
    assert_equal [ "3", "-2" ], Nokogiri::XML(musicxml).xpath("//key/fifths").map(&:text)
    result = Tef2::Exporter.export({ "version" => 2, "title" => "Meters", "source" => musicxml }, version: "tef3")
    parsed = Tef2::TableditV3Parser.parse(result[:bytes])
    assert_equal signatures, parsed[:measure_signatures]
    assert_equal [ 3, 3, -2 ], parsed[:measure_keys]
    assert_equal 96, parsed[:tempo]

    marks = [ { measure: 1, position: 0, string: 0, bytes: [ 0xB6, 0x6B, 0, 0xFE, 0, 0, 0, 2 ] }, { measure: 1, position: 64, string: 0, bytes: [ 0x37, 0x20, 4, 0xD6, 0, 0, 0, 2 ] },
             { measure: 1, position: 128, string: 0, bytes: [ 0x38, 0, 0x3F, 0, 0, 0, 0x10, 2 ] }, { measure: 2, position: 0, string: 4, bytes: [ 0xBD, 0, 0, 0, 0, 0, 0, 0 ] },
             { measure: 2, position: 64, string: 0, bytes: [ 0xF5, 0x41, 0x10, 0, 0, 0, 0, 0 ] }, { measure: 2, position: 128, string: 0, bytes: [ 0x3D, 0x0F, 1, 0, 0, 0, 0, 0 ] } ]
    tempos = [ { measure: 1, position: 0, string: 0, tempo: 240, duration: 4 }, { measure: 1, position: 512, string: 0, tempo: 180 } ]
    marked = Tef2::Exporter::Model.new(title: "Meters", tempo: 96, tuning: [ 62, 59, 55, 50, 67 ], measures: signatures,
      notes: notes, texts: [], chords: [], lyrics: nil, warnings: [], keys: [ 3, 3, -2 ], score_marks: marks, tempo_changes: tempos)
    original = Tef2::TableditV3Parser.parse(Tef2::Exporter::TableditWriter.build(marked))
    assert_equal marks.map { |mark| mark[:bytes] }, original[:score_marks].map { |mark| mark[:bytes] }
    assert_equal [ [ 240, 4 ], [ 180, 0 ] ], original[:tempo_changes].map { |change| change.values_at(:tempo, :duration) }
    imported = Tef2.convert(Tef2::Exporter::TableditWriter.build(marked))[:musicxml]
    result = Tef2::Exporter.export({ "version" => 2, "title" => "Meters", "source" => imported }, version: "tef3")
    exported = Tef2::TableditV3Parser.parse(result[:bytes])
    fields = %i[measure position string bytes]
    assert_equal original[:score_marks].map { |mark| mark.slice(*fields) }, exported[:score_marks].map { |mark| mark.slice(*fields) }
    assert_equal original[:tempo_changes].map { |change| change.slice(:measure, :position, :tempo) }, exported[:tempo_changes].map { |change| change.slice(:measure, :position, :tempo) }
    assert_equal [ 4, 0 ], exported[:tempo_changes].map { |change| change[:duration] }
    assert_empty exported[:chords]
    common = Tef2::Exporter::Model.new(title: "Common", tempo: 96, tuning: [ 62, 59, 55, 50, 67 ], measures: Array.new(2) { { numerator: 4, denominator: 4 } },
      notes: notes.first(2), texts: [], chords: [], lyrics: nil, warnings: [], tempo_changes: [ { measure: 1, position: 0, string: 0, tempo: 150 } ])
    tef2 = Tef2::Exporter.export({ "version" => 2, "title" => "Common", "source" => Tef2.convert(Tef2::Exporter::TableditWriter.build(common))[:musicxml] }, version: "tef2")
    assert_equal [ [ 1, 0, 150 ] ], Tef2::FullParser.parse(tef2[:bytes])[:tempo_changes].map { |change| change.values_at(:measure, :position, :tempo) }
    # Palette marks and a gradual change are TablEdit 3's alone.
    tef2 = Tef2::Exporter.export({ "version" => 2, "title" => "Meters", "source" => imported }, version: "tef2")
    assert_includes tef2[:warnings], "TEF2 export leaves out TablEdit palette marks."
    assert_includes tef2[:warnings], "TEF2 has no gradual tempo changes; each one is written as a change at its start."
  end

  test "writes the tablature staff's second voice as TablEdit's lower voice" do
    note = ->(voice, string, fret) { "<note><pitch><step>G</step><octave>3</octave></pitch><duration>2</duration><voice>#{voice}</voice><notations><technical><string>#{string}</string><fret>#{fret}</fret></technical></notations></note>" }
    lanes = ->(*voices) { voices.each_with_index.map { |voice, index| (index.zero? ? "" : "<backup><duration>4</duration></backup>") + note.(voice, index + 1, index) + note.(voice, index + 1, index + 2) }.join }
    xml = ->(body) { "<score-partwise><part-list><score-part id=\"P1\"/></part-list><part id=\"P1\"><measure number=\"1\"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>#{body}</measure></part></score-partwise>" }
    result = Tef2::Exporter.export({ "version" => 2, "title" => "Voices", "source" => xml.(lanes.("2", "3")) }, version: "tef3")
    assert_equal [ [ 0, 1 ], [ 0, 1 ], [ 1, 2 ], [ 1, 2 ] ], Tef2::TableditV3Parser.parse(result[:bytes])[:notes].map { |parsed| parsed.values_at(:string, :voice) }.sort
    refute result[:warnings].any? { |warning| warning.include?("two voices") }

    crowded = Tef2::Exporter.export({ "version" => 2, "title" => "Voices", "source" => xml.(lanes.("1", "2", "3")) }, version: "tef3")
    assert_includes crowded[:warnings], "TEF export keeps two voices per measure; later voices join the first."
    tef2 = Tef2::Exporter.export({ "version" => 2, "title" => "Voices", "source" => xml.(lanes.("1", "2")) }, version: "tef2")
    assert_includes tef2[:warnings], "TEF2 export writes the second voice's notes into the first voice."
  end

  test "exports a native score's neck-fret 5th-string notes from the string's own nut" do
    native = ->(convention, fret) do
      { "version" => 1, "title" => "Fifth", "tempo" => 96, "tuning" => [ 62, 59, 55, 50, 67 ], "fretConvention" => convention,
        "measures" => [ { "beats" => Array.new(4) { |index| { "duration" => 4, "notes" => [ { "string" => 5, "fret" => index.zero? ? fret : 0 } ] } } } ] }
    end
    fifth = ->(document) { Tef2::TableditV3Parser.parse(Tef2::Exporter.export(document, version: "tef3")[:bytes])[:notes].first[:fret] }

    assert_equal 2, fifth.(native.("fifth-string-neck", 7))
    assert_equal 2, fifth.(native.("relative-to-string-nut", 2))
  end

  test "converts the TablEdit 5th-string capo to and from Playtab's capo-relative frets" do
    note = ->(string, fret, position) { { measure: 0, position: position, duration: 256, string: string, fret: fret, effect1: 0, effect2: 0, effect3: 0, tie: false, grace: false } }
    build = ->(capo, banjo5, fifth_fret) do
      model = Tef2::Exporter::Model.new(title: "Fifth", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
        notes: [ note.(0, 1, 0), note.(4, fifth_fret, 256) ], texts: [], chords: [], lyrics: nil, warnings: [], instrument: { capo: capo, banjo5: banjo5 })
      Tef2::Exporter::TableditWriter.build(model)
    end
    {
      # [capo, banjo5, stored 5th-string fret] => [Playtab 5th-string fret, 5th-string capo field]
      [ 2, 2, 9 ] => [ "7", nil ],   # aligned: 5th-string capo at 7
      [ 2, 0, 3 ] => [ "8", "none" ], # no 5th-string capo under a capo: its neck fret
      [ 0, 2, 9 ] => [ "7", "7" ],    # only the 5th string capoed, at 7
      [ 3, 3, 2 ] => [ "7", nil ]     # stored below the 5th-string capo: its neck fret, as TablEdit shows it
    }.each do |(capo, banjo5, fret), (shown, field)|
      bytes = build.(capo, banjo5, fret)
      document = Nokogiri::XML(Tef2.convert(bytes)[:musicxml])
      assert_equal shown, document.at_xpath("//note[staff='2']/notations/technical[string='5']/fret").text, [ capo, banjo5, fret ].inspect
      written = document.at_xpath("//miscellaneous-field[@name='playtab-fifth-string-capo']")&.text
      field.nil? ? assert_nil(written) : assert_equal(field, written, [ capo, banjo5, fret ].inspect)
      exported = Tef2::TableditV3Parser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Fifth", "source" => document.to_xml }, version: "tef3")[:bytes])
      assert_equal [ capo, banjo5 ], exported[:track_data].first.values_at(:capo, :banjo5)
      assert_equal fret, exported[:notes].find { |parsed| parsed[:string] == 4 }[:fret]
    end
  end

  test "maps an edited 5th-string fret from below the capo from the capo again" do
    note = { measure: 0, position: 0, duration: 256, string: 4, fret: 2, effect1: 0, effect2: 0, effect3: 0, tie: false, grace: false }
    model = Tef2::Exporter::Model.new(title: "Fifth", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ note ], texts: [], chords: [], lyrics: nil, warnings: [], instrument: { capo: 3, banjo5: 3 })
    document = Nokogiri::XML(Tef2.convert(Tef2::Exporter::TableditWriter.build(model))[:musicxml])
    assert_equal "TEF below fifth capo 2", document.at_xpath("//note[staff='2']//other-technical").text
    document.at_xpath("//note[staff='2']/notations/technical/fret").content = "4"
    exported = Tef2::TableditV3Parser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Fifth", "source" => document.to_xml }, version: "tef3")[:bytes])
    assert_equal 7, exported[:notes].first[:fret]
  end

  test "keeps TablEdit lyrics aligned to notes through import and export" do
    lyrics = "1.[C]Twin-kle, twin-kle, [F]lit-tle [C]star\n2.Up a-bove the world so high"
    model = Tef2::Exporter::Model.new(title: "Lyrics", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ { measure: 0, position: 0, duration: 256, string: 0, fret: 0, effect1: 0, effect2: 0, effect3: 0, tie: false, grace: false } ],
      texts: [ { measure: 0, position: 0, text: "Verse" } ], chords: [], lyrics: "LYRICS & CHORDS", warnings: [], aligned_lyrics: lyrics)
    bytes = Tef2::Exporter::TableditWriter.build(model)
    parsed = Tef2::TableditV3Parser.parse(bytes)
    assert_equal lyrics, parsed[:aligned_lyrics]
    assert_equal [ "Verse" ], parsed[:texts].map { |text| text[:text] }
    imported = Tef2.convert(bytes)
    assert_includes imported[:warnings], "TablEdit lyrics aligned to notes are kept for TEF export but not shown under the notes."
    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Lyrics", "source" => imported[:musicxml] }, version: "tef3")
    again = Tef2::TableditV3Parser.parse(exported[:bytes])
    assert_equal [ lyrics, "LYRICS & CHORDS", [ "Verse" ] ], [ again[:aligned_lyrics], again[:lyrics_text], again[:texts].map { |text| text[:text] } ]
  end

  test "carries TablEdit Title Information through import and export" do
    info = { subtitle: "gDGBD tuning, level 2", comment: "arranged by A. Player\r\nexample.org", copyright: "(c) 2026 A. Player", internet_link: "https://example.org/tune" }
    model = Tef2::Exporter::Model.new(title: "Title Tune", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ { measure: 0, position: 0, duration: 256, string: 0, fret: 0, effect1: 0, effect2: 0, effect3: 0, tie: false, grace: false } ],
      texts: [], chords: [], lyrics: nil, warnings: [], title_information: info)
    bytes = Tef2::Exporter::TableditWriter.build(model)
    parsed = Tef2::TableditV3Parser.parse(bytes)
    assert_equal [ "Title Tune", *info.values ], parsed.values_at(:title, :subtitle, :comment, :copyright, :internet_link)

    document = Nokogiri::XML(Tef2.convert(bytes)[:musicxml])
    assert_equal [ "Title Tune", info[:subtitle], info[:copyright], info[:internet_link], info[:comment] ], [
      document.at_xpath("//work/work-title").text, document.at_xpath("//credit[credit-type='subtitle']/credit-words").text,
      document.at_xpath("//identification/rights").text, document.at_xpath("//identification/source").text,
      document.at_xpath("//miscellaneous-field[@name='playtab-tef-comment']").text
    ]
    exported = Tef2::TableditV3Parser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Title Tune", "source" => document.to_xml }, version: "tef3")[:bytes])
    assert_equal parsed.values_at(:title, :subtitle, :comment, :copyright, :internet_link), exported.values_at(:title, :subtitle, :comment, :copyright, :internet_link)

    # A score made in Playtab keeps its composer and arranger as comments.
    document.at_xpath("//miscellaneous-field[@name='playtab-tef-comment']").remove
    document.at_xpath("//identification").add_child('<creator type="composer">Trad.</creator><creator type="arranger">B. Picker</creator>')
    authored = Tef2::TableditV3Parser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Title Tune", "source" => document.to_xml }, version: "tef3")[:bytes])
    assert_equal "Composer: Trad.\r\nArranged by: B. Picker", authored[:comment]
  end

  test "keeps and reports TablEdit records of an unknown kind" do
    unknown = { measure: 0, position: 128, string: 2, bytes: [ 0x3A, 1, 2, 3, 4, 5, 6, 7 ] }
    model = Tef2::Exporter::Model.new(title: "Unknown", tempo: 100, tuning: [ 62, 59, 55, 50, 67 ], measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ { measure: 0, position: 0, duration: 256, string: 0, fret: 0, effect1: 0, effect2: 0, effect3: 0, tie: false, grace: false } ],
      texts: [], chords: [], lyrics: nil, warnings: [], score_marks: [ unknown, unknown.merge(position: 256) ])
    imported = Tef2.convert(Tef2::Exporter::TableditWriter.build(model))
    assert_includes imported[:warnings], "TablEdit records of an unknown kind (0x3A ×2) are kept for TEF export but not shown."
    exported = Tef2::TableditV3Parser.parse(Tef2::Exporter.export({ "version" => 2, "title" => "Unknown", "source" => imported[:musicxml] }, version: "tef3")[:bytes])
    assert_equal [ [ 128, 2, unknown[:bytes], true ], [ 256, 2, unknown[:bytes], true ] ], exported[:score_marks].map { |mark| mark.values_at(:position, :string, :bytes, :unknown) }
  end

  test "reports malformed documents and TEF2 limits" do
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.from(nil) }
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.from_native({ "version" => 2 }) }
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.from_native({ "version" => 1, "measures" => [] }) }
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.from_native({ "version" => 1, "measures" => [ { "beats" => [] } ] }) }
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter.export({ "version" => 2, "source" => "<score-partwise>" }, version: "tef2") }
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter.export(native_document.merge("version" => "bad"), version: "tef2") }

    base = { title: "x", tempo: 120, measures: [ { numerator: 4, denominator: 4 } ], notes: [], texts: [], chords: [], lyrics: nil, warnings: [] }
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.new(**base, tuning: []) }
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.new(**base, tuning: [ 300, 59, 55, 50, 67 ]) }
    bad_note = { measure: 0, position: 0, duration: 256, string: 5, fret: 0 }
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.new(**base, tuning: [ 62, 59, 55, 50, 67 ], notes: [ bad_note ]) }
    bad_fret = bad_note.merge(string: 0, fret: 50)
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.new(**base, tuning: [ 62, 59, 55, 50, 67 ], notes: [ bad_fret ]) }
    bad_measure = bad_note.merge(string: 0, measure: 1)
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter::Model.new(**base, tuning: [ 62, 59, 55, 50, 67 ], notes: [ bad_measure ]) }

    # TEF2 holds one meter for the file; a shorter measure states its own.
    meters = [ { numerator: 1, denominator: 4 }, { numerator: 6, denominator: 8 }, { numerator: 3, denominator: 4 }, { numerator: 2, denominator: 4 } ]
    mixed = Tef2::Exporter::Model.new(**base, tuning: [ 62, 59, 55, 50, 67 ], measures: meters,
      notes: [ bad_note.merge(string: 0, measure: 0, position: 0), bad_note.merge(string: 1, measure: 3, position: 256, duration: 256) ])
    parsed = Tef2::FullParser.parse(Tef2::Exporter::LegacyWriter.build(mixed))
    assert_equal [ 6, 8 ], parsed[:time_signature].values_at(:numerator, :denominator)
    assert_equal meters, parsed[:measure_signatures]
    assert_equal [ [ 0, 0, 0 ], [ 3, 256, 1 ] ], parsed[:notes].map { |note| note.values_at(:measure, :position, :string) }
    high_fret = imported_document.merge("source" => imported_document["source"].sub("<fret>1</fret>", "<fret>30</fret>"))
    assert_raises(Tef2::Exporter::Invalid) { Tef2::Exporter.export(high_fret, version: "tef2") }
  end

  private

  def native_document
    {
      "version" => 1, "title" => "Native", "tempo" => 120, "tuning" => [ 62, 59, 55, 50, 67 ],
      "measures" => [ { "beats" => [
        { "duration" => 4, "notes" => [ { "string" => 1, "fret" => 0 } ] },
        { "duration" => 4, "notes" => [] }, { "duration" => 4, "notes" => [] }, { "duration" => 4, "notes" => [] }
      ] } ]
    }
  end

  def imported_document
    {
      "version" => 2, "kind" => "musicxml", "title" => "Imported", "sourceName" => "import.musicxml", "sourceFormat" => "musicxml", "warnings" => [],
      "source" => <<~XML
        <score-partwise><identification><miscellaneous><miscellaneous-field name="playtab-lyrics">LYRICS &amp; CHORDS
        Row one</miscellaneous-field></miscellaneous></identification><part><measure number="1"><attributes><divisions>256</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staff-details number="2"><staff-tuning line="1"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="2"><tuning-step>D</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="3"><tuning-step>G</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="4"><tuning-step>B</tuning-step><tuning-octave>3</tuning-octave></staff-tuning><staff-tuning line="5"><tuning-step>D</tuning-step><tuning-octave>4</tuning-octave></staff-tuning></staff-details></attributes><direction><direction-type><words>Verse</words></direction-type></direction><forward><duration>64</duration></forward><harmony><root><root-step>G</root-step></root><kind>major</kind></harmony>#{technique_note(1, "hammer-on") }#{technique_note(2, "pull-off")}#{technique_note(3, "slide")}#{technique_note(4, "bend")}</measure></part></score-partwise>
      XML
    }
  end

  def technique_note(fret, technique)
    thumb = technique == "slide" ? "<other-technical>TEF fingering T</other-technical>" : ""
    "<note><pitch><step>D</step><octave>4</octave></pitch><duration>64</duration><staff>2</staff><notations><technical><string>1</string><fret>#{fret}</fret><fingering>#{fret}</fingering>#{thumb}<#{technique} type=\"start\"><bend-alter>0.5</bend-alter></#{technique}></technical></notations></note>"
  end
end
