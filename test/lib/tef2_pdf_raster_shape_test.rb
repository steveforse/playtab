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

  test "gray zero recovery requires a wide middle with a light top and right edge" do
    [ [ true, ->(r, c) { r.between?(9, 11) || c == 0 } ],
      [ false, ->(r, c) { c == 0 } ],
      [ false, ->(r, c) { r < 3 || r.between?(9, 11) } ],
      [ false, ->(r, c) { r.between?(9, 11) || c >= 7 } ] ].each do |expected, ink|
      component, pixels = bitmap(22, &ink)
      assert_equal expected, @recognizer.send(:gray_zero_shape?, component, pixels, 10)
    end
  end

  test "signature zones require tall nearby digits on distinct staff rows" do
    lines = [ 30, 54, 78, 102, 126 ]
    digit = { x: 10, y: 20, width: 10, height: 20 }
    zone = ->(components) { @recognizer.send(:signature_zone?, components, 0, 0, lines) }
    assert zone.call([ digit, digit.merge(y: 44) ])
    assert_not zone.call([ digit, digit.merge(x: 80) ])
    assert_not zone.call([ digit, digit.merge(height: 9) ])
    assert_not zone.call([ digit, digit.merge(y: 200) ])
    assert_not zone.call([ digit, digit.merge(x: 30) ])
  end

  test "glyph OCR replaces only fallback zeroes and suppresses signature digits" do
    page = Struct.new(:height).new(200)
    lines = [ 30, 54, 78, 102, 126 ]
    group = { x0: 100, row: 0 }
    notes = lambda do |value, existing = [], components = [], groups = [ group ]|
      @recognizer.send(:raster_glyph_notes, components, nil, 200, 0, 0, lines, page, 1, 1, nil,
                       existing_notes: existing, groups: groups, values: [ value ])
    end
    [ nil, "12", "X" ].each { |value| assert_empty notes.call(value) }
    assert_equal 3, notes.call("3").first[:fret]
    existing = { x: 100, string: 0, fallback_zero: true }
    assert_equal 3, notes.call("3", [ existing ]).first[:fret]
    assert_empty notes.call("9", [ existing ])
    assert_empty notes.call("0", [ existing ])
    assert_empty notes.call("3", [ existing.merge(fallback_zero: false) ])
    assert_equal 3, notes.call("3", [ existing.merge(string: 1) ]).first[:fret]
    digits = [ { x: 10, y: 20, height: 20 }, { x: 10, y: 44, height: 20 } ]
    assert_empty notes.call("3", [], digits, [ group.merge(x0: 10) ])
    assert_equal 3, notes.call("3", [], digits).first[:fret]
  end

  test "ring zero recognition skips staff rows outside the glyph and rejects short off-center holes" do
    component, pixels = bitmap(22) { |r, c| r < 2 || r >= 20 || c < 2 || c >= 8 }
    assert @recognizer.send(:ring_zero_shape?, component, pixels, 10, [ -10, 30 ])
    _, short_hole = bitmap(22) { |r, c| !(r.between?(2, 6) && c.between?(2, 7)) }
    assert_not @recognizer.send(:ring_zero_shape?, component, short_hole, 10)
    _, shifted_hole = bitmap(22) { |r, c| !(r.between?(1, 11) && c.between?(2, 7)) }
    assert_not @recognizer.send(:ring_zero_shape?, component, shifted_hole, 10)
    _, letter = bitmap(22) { |r, c| (r < 7 && (c < 2 || c >= 8 || r < 2 || r >= 5)) || (r.between?(7, 14) && c < 2) }
    assert @recognizer.send(:technique_letter_shape?, component, letter, 10, [])
    assert_not @recognizer.send(:technique_letter_shape?, component, "\xff".b * 220, 10, [])
  end
end
