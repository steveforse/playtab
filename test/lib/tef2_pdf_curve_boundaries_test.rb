require "test_helper"
require "tef2/pdf_recognizer"

class Tef2PdfCurveBoundariesTest < ActiveSupport::TestCase
  setup { @recognizer = Tef2::PdfRecognizer.new }

  def events(second_fret: 2, first_y: 120)
    [ { x: 10, notes: [ { x: 10, y: first_y, string: 0, fret: 2 } ] },
      { x: 40, notes: [ { x: 40, y: 120, string: 0, fret: second_fret } ] } ]
  end

  def system(boxes)
    { bars: [ 0, 100 ], top: 100, bottom: 140, curve_boxes: boxes }
  end

  def boxes
    [ { x: 20, y: 126, width: 8, height: 2 }, { x: 32, y: 126, width: 8, height: 2 } ]
  end

  test "a pair of tie curves attaches only to adjacent notes of one pitch and string" do
    marks = @recognizer.send(:ties_for_measure, system(boxes), 2, events, [ 0, 256 ], 0, 100)
    assert_equal [ { measure: 2, position: 0, string: 0, type: "start" },
                   { measure: 2, position: 256, string: 0, type: "stop" } ], marks
    [ events(second_fret: 3), events(first_y: 100), events.first(1) ].each do |notes|
      assert_empty @recognizer.send(:ties_for_measure, system(boxes), 2, notes, [ 0, 256 ], 0, 100)
    end
  end

  test "tie curves must have compatible heights horizontal gaps and widths" do
    assert_equal [ { left: 20, right: 40, y: 126.0 } ], @recognizer.send(:tie_spans, system(boxes.reverse))
    [ { y: 130 }, { x: 50 }, { x: 29 } ].each do |change|
      assert_empty @recognizer.send(:tie_spans, system([ boxes.first, boxes.last.merge(change) ]))
    end
    assert_empty @recognizer.send(:tie_spans, system([ boxes.first.merge(width: 13), boxes.last ]))
  end

  test "a vector slide needs a short diagonal with a nearby destination on the same string" do
    source = { x: 16, y: 123.5, string: 0, fret: 2 }
    destination = { x: 28, y: 123.5, string: 0, fret: 4 }
    make = ->(origin, target, segment) { { bars: [ 0, 100 ], top: 100, bottom: 140, measure_start: 2,
      events: [ { x: origin[:x], notes: [ origin ] }, { x: target[:x], notes: [ target ] } ], segments: [ segment ] } }
    segment = [ 20, 125, 23, 128 ]
    marks = @recognizer.send(:vector_slide_techniques_for_system, make.call(source, destination, segment))
    assert_equal 1, marks.length
    assert_equal({ measure: 2, string: 0, type: "slide", label: "s", confidence: "medium" }, marks.first.except(:position))
    [ [ source, destination, [ 20, 180, 23, 183 ] ],
      [ source, destination, [ 20, 125, 40, 128 ] ],
      [ source, destination.merge(x: 60), segment ],
      [ source, destination.merge(string: 1), segment ],
      [ source.merge(y: 90), destination, segment ],
      [ source.merge(x: 30), destination, segment ],
      [ source, destination.merge(x: 18), segment ] ].each do |origin, target, line|
      assert_empty @recognizer.send(:vector_slide_techniques_for_system, make.call(origin, target, line))
    end
  end

  test "the page receiver ignores unsupported curve operands and missing delegation targets" do
    receiver = Tef2::PdfRecognizer::PageReceiver.new
    receiver.append_curved_segment("bad", nil)
    assert_empty receiver.curve_boxes
    assert_nil receiver.unknown_graphics_operator
    receiver.instance_variable_set(:@state, Object.new)
    assert_nil receiver.unknown_graphics_operator
    receiver.time_signature_symbols.concat([
      { x: 10, y: 100, code: 33 }, { x: 10, y: 90, code: 34 },
      { x: 50, y: 90, code: 34 }, { x: 10, y: 130, code: 34 }
    ])
    assert_equal [ { numerator: nil, denominator: 4, x: 10.0, y: 100 } ], receiver.time_signature_markers
  end

  test "repeat dot recovery drops oversized paths and disconnected specks" do
    boxes = [ { x: 10, y: 10, width: 5, height: 2 }, { x: 20, y: 20, width: 2, height: 2 } ]
    assert_empty @recognizer.send(:circle_centers, boxes)
    assert_empty @recognizer.send(:silent_stem_positions, [ [ 20, 81, 20, 95 ] ], 100, 0, 100, [])
  end

  test "equivalent tie spans are deduplicated and duration dots follow the last fret digit" do
    assert_equal 1, @recognizer.send(:tie_spans, system(boxes + [ boxes.first.dup ])).length
    assert @recognizer.send(:duration_dot?, { x: 10, end_x: 15, y: 100 }, [ { text: ".", x: 20, y: 100 } ])
    receiver = Tef2::PdfRecognizer::PageReceiver.new
    receiver.time_signature_symbols.concat([ { x: 10, y: 100 }, { x: 10, y: 90 } ])
    receiver.stub(:time_signature_from_symbols, ->(*) { raise ArgumentError, "malformed symbol" }) do
      assert_empty receiver.time_signature_markers
    end
  end

  test "staff boundaries ignore note stems and full-height strokes outside the system" do
    horizontals = [ 100, 110, 120, 130, 140 ].map { |y| [ 10, y, 110, y ] }
    verticals = [ 10, 50, 110, 150 ].map { |x| [ x, 100, x, 140 ] }
    texts = [ { x: 50, y: 136.4, text: "3" }, { x: 80, y: 126.4, text: "2" } ]
    systems = @recognizer.send(:systems, texts, horizontals + verticals)
    assert_equal [ 10.0, 110.0 ], systems.first[:bars]
    assert_equal [ 3, 2 ], systems.first[:events].flat_map { |event| event[:notes].map { |note| note[:fret] } }
  end
end
