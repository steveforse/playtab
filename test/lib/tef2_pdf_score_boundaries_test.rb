require "test_helper"
require "tef2/pdf_recognizer"

class Tef2PdfScoreBoundariesTest < ActiveSupport::TestCase
  setup { @recognizer = Tef2::PdfRecognizer.new }

  def event(x, **changes)
    { x: x, notes: [ { x: x, y: 120, string: 0, fret: 2 }.merge(changes) ] }
  end

  def system(events, texts = [], segments: [])
    { page: 0, bars: [ 0, 100 ], top: 100, bottom: 140,
      events: events, texts: texts, segments: segments, curve_boxes: [] }
  end

  def build(systems)
    @recognizer.send(:build_score, [ { texts: [], systems: systems } ], systems, "Scan.pdf",
      time_signature: { numerator: 4, denominator: 4 }, raster: true)
  end

  test "uncertain frets name one measure several frets or a bounded list of many measures" do
    one = build([ system([ event(10, uncertain: true) ]) ])
    assert_includes one[:warnings], "1 scanned fret was hard to read (measure 1); they are shown in red until you edit or confirm them."
    pair = build([ system([ event(10, uncertain: true), event(40, uncertain: true) ]) ])
    assert_includes pair[:warnings], "2 scanned frets were hard to read (measure 1); they are shown in red until you edit or confirm them."
    many = build(Array.new(13) { system([ event(10, uncertain: true) ]) })
    assert_includes many[:warnings], "13 scanned frets were hard to read (measures 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, …); they are shown in red until you edit or confirm them."
  end

  test "a nearby grace attaches its fret and transition to the ordinary destination" do
    result = build([ system([ event(10, grace: true, fret: 1, grace_technique: "slide-in"), event(18, fret: 4) ]) ])
    assert_equal 1, result[:notes].length
    assert_equal({ fret: 4, grace_note_fret: 1, grace_note_technique: "slide-in" }, result[:notes].first.slice(:fret, :grace_note_fret, :grace_note_technique))
    assert_raises(Tef2::PdfRecognizer::Error) { build([ system([ event(10, grace: true) ]) ]) }
  end

  test "triplet labels mark all three events in a complete group" do
    # The beam under the "3" covers the group; a lone "3" with no beam is not a triplet (see below).
    beam = [ [ 25, 84, 70, 84 ] ]
    result = build([ system([ event(10), event(35), event(60) ], [ { x: 35, y: 80, text: "3" } ], segments: beam) ])
    assert_equal [ true, true, true ], result[:notes].map { |note| note[:tuplet] }
    last = build([ system([ event(76) ], [ { x: 90, y: 80, text: "3" } ], segments: [ [ 80, 84, 100, 84 ] ]) ])
    assert last[:notes].first[:tuplet]
    assert_equal [ 853, 939 ], last[:rests].select { |rest| rest[:tuplet] }.map { |rest| rest[:position] }
    lone = build([ system([ event(10), event(35), event(60) ], [ { x: 35, y: 80, text: "3" } ]) ])
    assert_equal [ false, false, false ], lone[:notes].map { |note| note[:tuplet] }
  end

  test "a dotted pattern refines the inferred rhythmic grid" do
    notes = (0..6).map { |index| event(10 + index * 12).merge(dotted: [ 0, 3, 6 ].include?(index)) }
    fine = system(notes)
    result = build([ fine ])
    assert_match(/sixteenth-note/, result[:warnings][1])
    assert_equal 32, fine[:measure_layouts].first[:step]
    simple = system([ event(10).merge(dotted: true), event(40) ])
    build([ simple ])
    assert_equal 64, simple[:measure_layouts].first[:step]
  end

  test "printed rests retain a geometric position when beam timing excludes rest events" do
    result = build([ system([ event(10).merge(beam_count: 1), event(40).merge(beam_count: 1) ],
                            [ { text: "\uF051", x: 70, y: 120 } ]) ])
    assert result[:rests].any? { |rest| rest[:position].positive? }
  end
end
