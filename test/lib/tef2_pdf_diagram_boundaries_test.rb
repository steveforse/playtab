require "test_helper"
require "tef2/pdf_recognizer"

class Tef2PdfDiagramBoundariesTest < ActiveSupport::TestCase
  setup { @recognizer = Tef2::PdfRecognizer.new }

  def call(method, *args)
    @recognizer.send(method, *args)
  end

  def segments
    [ 100, 106, 112, 118, 124 ].map { |y| [ 20, y, 35, y ] } +
      [ 20, 25, 30, 35 ].map { |x| [ x, 100, x, 124 ] }
  end

  def markers
    [ 20, 25, 30, 35 ].flat_map { |x| [ 126, 127, 128 ].map { |y| { x: x, y: y, width: 2, height: 2 } } }
  end

  test "diagram recovery rejects distant invalid or missing labels and incomplete finger markers" do
    label = { x: 25, y: 132, text: "G Maj" }
    [ [], [ label.merge(x: 100) ], [ label.merge(y: 150) ], [ label.merge(text: "noise") ] ].each do |texts|
      assert_empty call(:chord_diagrams_for_page, texts, segments, markers)
    end
    assert_empty call(:chord_diagrams_for_page, [ label ], segments, markers.drop(3))
    noise = [ { x: 100, y: 126, width: 2, height: 2 }, { x: 20, y: 90, width: 2, height: 2 } ]
    assert_equal [ 0, 0, 0, 0, -1 ], call(:chord_diagrams_for_page, [ label ], segments, markers + noise).first[:strings]
    grid = call(:chord_diagram_grids, segments).first
    assert_nil call(:chord_marker_fret, { y: 90 }, grid)
    @recognizer.stub(:chord_marker_fret, nil) do
      assert_empty call(:chord_diagrams_for_page, [ label ], segments, markers)
    end
  end

  test "grid recovery rejects insufficient horizontal bars and uneven string spacing" do
    assert_empty call(:chord_diagram_grids, segments.drop(3))
    uneven = segments.map { |x1, y1, x2, y2| [ x1 == 25 ? 21 : x1, y1, x2 == 25 ? 21 : x2, y2 ] }
    assert_empty call(:chord_diagram_grids, uneven)
  end
end
