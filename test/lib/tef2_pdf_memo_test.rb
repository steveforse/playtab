require "test_helper"
require "tef2/pdf_recognizer"
require "tef2/pdf_vector_recognizer"

# The PDF recognizers reuse per-page results across systems and measures. These
# tests pin that each result is computed once per page and is the same result.
class Tef2PdfMemoTest < ActiveSupport::TestCase
  test "circle centers are found once per list of curve boxes" do
    recognizer = Tef2::PdfRecognizer.new
    boxes = [ { x: 1, y: 1, width: 2, height: 2 } ]
    other = [ { x: 5, y: 5, width: 2, height: 2 } ]
    calls = 0
    recognizer.stub(:circle_centers, ->(list) { calls += 1; [ [ list.length, 0 ] ] }) do
      3.times { assert_equal [ [ 1, 0 ] ], recognizer.send(:circle_centers_for, boxes) }
      assert_equal [ [ 1, 0 ] ], recognizer.send(:circle_centers_for, other)
    end

    assert_equal 2, calls
  end

  test "curve dot centers are found once per list of curve boxes" do
    recognizer = Tef2::PdfRecognizer.new
    boxes = [ { x: 1, y: 1, width: 1, height: 1 } ]
    calls = 0
    recognizer.stub(:find_curve_dot_centers, ->(_list) { calls += 1; [ { x: 1, y: 2 } ] }) do
      2.times { assert_equal [ { x: 1, y: 2 } ], recognizer.send(:curve_dot_centers, boxes) }
    end

    assert_equal 1, calls
  end

  test "a subpath is flattened once and the same polyline is reused" do
    recognizer = Tef2::PdfVectorRecognizer.new
    subpath = { start: [ 0.0, 0.0 ], segments: [ { kind: :line, x: 10.0, y: 0.0 } ] }
    calls = 0
    flatten = recognizer.method(:flatten_subpath)
    recognizer.stub(:flatten_subpath, ->(item) { calls += 1; flatten.call(item) }) do
      first = recognizer.send(:flattened_subpath, subpath)
      second = recognizer.send(:flattened_subpath, subpath)

      assert_same first, second
      assert_equal [ [ 0.0, 0.0 ], [ 10.0, 0.0 ] ], first
    end

    assert_equal 1, calls
  end

  test "a container box covers an inner box only from a grid cell they share" do
    recognizer = Tef2::PdfVectorRecognizer.new
    random = Random.new(11)
    checked = 0
    3000.times do
      outer = random_box(random)
      inner = random_box(random)
      next unless recognizer.send(:box_contains?, outer, inner)

      checked += 1
      shared = recognizer.send(:box_cells, outer) & recognizer.send(:box_cells, inner)
      assert_not_empty shared, "#{outer.inspect} contains #{inner.inspect} but shares no grid cell"
    end

    assert_operator checked, :>, 0
  end

  private

  # Boxes of glyph size, often placed near each other so that containment
  # (within the half point of slack) happens.
  def random_box(random)
    x0 = random.rand(0.0..64.0).round(1)
    y0 = random.rand(0.0..64.0).round(1)
    [ x0, x0 + random.rand(0.5..16.0).round(1), y0, y0 + random.rand(0.5..16.0).round(1) ]
  end
end
