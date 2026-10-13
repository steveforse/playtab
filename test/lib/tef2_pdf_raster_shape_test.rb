require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterShapeTest < ActiveSupport::TestCase
  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def bitmap(height, &ink)
    data = height.times.map { |row| 10.times.map { |column| ink.call(row, column) ? "\x00" : "\xff" }.join }.join.b
    [ { x: 0, y: 0, width: 10, height: height }, data ]
  end

  def hint(component, pixels)
    @recognizer.send(:gray_digit_shape_hint, component, pixels, 10)
  end

  test "gray digit hints distinguish short and tall threes twos and fours" do
    short_three = bitmap(14) { |row, column| row < 3 || column >= 7 }
    two = bitmap(18) { |row, column| row < 3 || row >= 15 || column == 9 - row / 2 }
    tall_three = bitmap(22) { |row, column| row < 3 || column >= 7 }
    four = bitmap(22) { |row, column| column >= 7 || (row.between?(3, 18) && column.between?(4, 6)) || row.between?(10, 12) }
    assert_equal "3", hint(*short_three)
    assert_equal "2", hint(*two)
    assert_equal "3", hint(*tall_three)
    assert_equal "4", hint(*four)
    assert_nil hint(*bitmap(22) { false })
    assert_nil hint(short_three.first.merge(height: 8), short_three.last)
    assert_nil hint(short_three.first.merge(width: 6), short_three.last)
    assert_nil hint(short_three.first, nil)
  end

  test "shape recovery fills an unread digit but preserves confident component or glyph OCR" do
    component, pixels = bitmap(14) { |row, column| row < 3 || column >= 7 }
    group = { row: 0, x0: 0, x1: 10 }
    recover = lambda do |initial, groups, glyphs|
      values = [ initial ]
      @recognizer.send(:recover_gray_digit_values!, values, [ component ], pixels, 10, groups, glyphs, 0, [ 7 ])
      values
    end
    assert_equal [ "3" ], recover.call(nil, [], [])
    assert_equal [ "4" ], recover.call("4", [], [])
    assert_equal [ nil ], recover.call(nil, [ group ], [ "9" ])
    assert_equal [ "3" ], recover.call(nil, [ group ], [ "0" ])
    values = [ nil ]
    @recognizer.send(:recover_gray_digit_values!, values, [ component ], "\xff".b * 140, 10, [], [], 0, [ 7 ])
    assert_equal [ nil ], values
  end

  test "fingering widths distinguish I T and M without accepting an oversized mark" do
    { 8 => "I", 14 => "T", 30 => "M" }.each do |width, expected|
      assert_equal expected, @recognizer.send(:raster_fingering_value, width)
    end
    assert_nil @recognizer.send(:raster_fingering_value, 36)
    assert_not @recognizer.send(:gray_zero_shape?, { width: 10, height: 22 }, nil, 10)
  end
end
