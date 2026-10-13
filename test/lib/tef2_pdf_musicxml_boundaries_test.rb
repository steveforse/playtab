require "test_helper"
require "tef2/pdf_musicxml_builder"

class Tef2PdfMusicxmlBoundariesTest < ActiveSupport::TestCase
  setup { @builder = Tef2::PdfMusicxmlBuilder.new }

  def note(**changes)
    { measure: 0, position: 0, string: 0, fret: 2 }.merge(changes)
  end

  def xml(**changes)
    Nokogiri::XML(@builder.build({ measures: 1, notes: [ note ] }.merge(changes)))
  end

  test "unmatched markings never attach to an unrelated note" do
    missing = note(position: 64)
    score = {
      techniques: %w[hammer-on slide-in rake thumb].map { |type| missing.merge(type: type, label: "/") },
      ties: [ missing.merge(type: "start") ],
      strums: [ missing.merge(direction: "down"), note.merge(direction: "sideways") ],
      fingerings: [ missing.merge(value: "T") ]
    }
    [ :techniques_by_note, :printed_markers_by_note, :ties_by_note, :rakes_by_note, :strums_by_note, :fingerings_by_note ].each do |method|
      assert_empty @builder.send(method, score, [ note ])
    end
  end

  test "rejects reversed fret transitions missing destinations and excessive measure gaps" do
    [
      [ [ note, note(position: 64, fret: 1) ], "hammer-on" ],
      [ [ note, note(position: 64, fret: 3) ], "pull-off" ],
      [ [ note ], "slide" ],
      [ [ note, note(measure: 4, fret: 3) ], "hammer-on" ]
    ].each do |notes, type|
      assert_empty @builder.send(:techniques_by_note, { techniques: [ note.merge(type: type) ] }, notes)
    end
  end

  test "fingerings discard empty and duplicate values and duplicate thumb markings" do
    score = { fingerings: [ note.merge(value: ""), note.merge(value: "T"), note.merge(value: "T") ],
              techniques: [ note.merge(type: "thumb"), note.merge(type: "thumb") ] }
    assert_equal [ "T" ], @builder.send(:fingerings_by_note, score, [ note ]).values
    document = xml(notes: [ note, note(position: 256) ], fingerings: [ note.merge(value: "m"), note(position: 256).merge(value: "1") ])
    assert_includes document.xpath("//other-technical").map(&:text), "TEF right-hand fingering m"
    assert_equal [ "1" ], document.xpath("//fingering").map(&:text)
  end

  test "a grace slide is printed once even when a standalone marker names the same note" do
    grace = note.merge(grace_note_fret: 1, grace_note_technique: "slide-in")
    document = xml(notes: [ grace ], techniques: [ note.merge(type: "slide-in", label: "/") ])
    assert_equal [ "TEF slide /" ], document.xpath("//other-technical").map(&:text)
    assert_equal 1, document.xpath("//grace").length
  end

  test "duplicate technique insertion preserves one copy of the mark" do
    result = {}
    mark = { xml_type: "hammer-on", marker_type: "start", label: "H" }
    2.times { @builder.send(:add_technique, result, :origin, mark) }
    assert_equal [ mark ], result[:origin]
  end

  test "flat chords and below-staff sections retain offsets without an invalid first fret" do
    document = xml(
      sections: [ { position: 256, text: "Verse", below: true } ],
      chords: [ { position: 256, name: "Bb min" } ],
      chord_diagrams: [ { name: "Bb min", strings: [ 0, 1, 2, 3, 4 ], first_fret: 0 } ],
      rests: [ { measure: 0, position: 512, tuplet: true } ]
    )
    assert_equal "-1", document.at_xpath("//root-alter").text
    assert_nil document.at_xpath("//harmony")["data-playtab-first-fret"]
    assert_equal "below", document.at_xpath("//direction[direction-type/words]")["placement"]
    assert_equal "960", document.at_xpath("//harmony/offset").text
    assert_equal "3", document.at_xpath("//note[rest]/time-modification/actual-notes").text
    assert_equal 58, @builder.send(:pitch_from_token, "Bb", 3)
    assert_equal 58, @builder.send(:pitch_from_token, "B♭", 3)
  end

  test "fifth-string neck frets sound from the short string nut and opening chords need no offset" do
    document = xml(notes: [ note(string: 4, fret: 7) ], chords: [ { name: "G", position: 0 } ])
    assert_equal "A", document.at_xpath("//note/pitch/step").text
    assert_equal "4", document.at_xpath("//note/pitch/octave").text
    assert_nil document.at_xpath("//harmony/offset")
  end

  test "duplicate tie marks produce one span and an ending starting at the right bar gets no extra stop" do
    origin = note.merge(type: "start")
    destination = note(position: 256).merge(type: "stop")
    document = xml(notes: [ note, note(position: 256) ], ties: [ origin, origin, destination, destination ],
      endings: [ { measure: 0, number: 1, type: "start", location: "right" } ])
    assert_equal [ "start", "stop" ], document.xpath("//tied").map { |mark| mark["type"] }
    assert_equal [ "start" ], document.xpath("//ending").map { |mark| mark["type"] }
    assert_equal "right", document.at_xpath("//ending/parent::barline")["location"]
  end

  test "nearby detected positions that round to the same tick retain a minimum duration" do
    document = xml(notes: [ note(position: 0), note(position: 0.01, fret: 3) ])
    assert_equal "120", document.xpath("//note[not(rest)]/duration").first.text
    assert_equal 2, document.xpath("//note[not(rest)]").length
  end
end
