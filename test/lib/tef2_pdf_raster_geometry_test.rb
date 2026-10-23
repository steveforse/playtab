require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterGeometryTest < ActiveSupport::TestCase
  LINES = [ 20, 44, 68, 92, 116 ].freeze
  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def call(method, *args)
    @recognizer.send(method, *args)
  end

  def paint(pixels, width, xs, ys)
    ys.each { |y| xs.each { |x| pixels.setbyte(y * width + x, 0) } }
  end

  test "repeat dots on the right mean forward and dots on the left mean backward" do
    [ [ 70, "forward" ], [ 40, "backward" ] ].each do |left, direction|
      pixels = "\xff".b * (120 * 160)
      [ 30, 54 ].each { |top| paint(pixels, 120, left..left + 2, top..top + 2) }
      assert_equal [ { boundary: 30.25, direction: direction } ], call(:raster_repeat_barlines, pixels, 120, LINES, [ [ 60, 61 ], [ 90 ] ], 0.5)
    end
    assert_empty call(:raster_repeat_barlines, "\xff".b * (120 * 160), 120, LINES, [ [ 60, 61 ] ])
  end

  test "repeat dots exclude staff ink and retain the bounds of irregular connected marks" do
    pixels = "\xff".b * (120 * 160)
    paint(pixels, 120, 60..90, [ 20, 44 ])
    paint(pixels, 120, [ 75 ], [ 30 ])
    paint(pixels, 120, 74..76, [ 31 ])
    paint(pixels, 120, 73..76, [ 32 ])
    assert_equal [ { width: 4, height: 3, area: 8 } ], call(:raster_dot_components, pixels, 120, LINES, 65..85)
    assert_empty call(:raster_dot_components, pixels, 120, LINES, -20..-1)
  end

  test "bar boundaries reject stems and long strokes missing a staff gap" do
    pixels = "\xff".b * (120 * 160)
    paint(pixels, 120, [ 20 ], 30..120)
    paint(pixels, 120, [ 40 ], 0..116)
    paint(pixels, 120, 60..61, 20..116)
    assert_equal [ [ 60, 61 ] ], call(:raster_boundary_clusters, pixels, 120, 160, 20, 116, 10, 100, LINES)
  end

  test "ending brackets associate only with two distinct nearby measure boundaries" do
    pixels = "\xff".b * (120 * 240)
    paint(pixels, 120, 10..59, [ 50 ])
    paint(pixels, 120, 60..110, [ 60 ])
    paint(pixels, 120, 30..39, [ 70 ])
    paint(pixels, 120, 36..54, [ 80 ])
    paint(pixels, 120, 35..85, [ 90 ])
    assert_equal [ { first_measure: 0, last_measure: 0 }, { first_measure: 1, last_measure: 1 } ], call(:raster_ending_spans, pixels, 120, 200, 10, 110, [ 10, 60, 110 ])
  end

  test "line extensions bridge small breaks but stop at a wide gap" do
    pixels = "\xff".b * 30
    paint(pixels, 30, 2..5, [ 0 ])
    paint(pixels, 30, 8..11, [ 0 ])
    paint(pixels, 30, 20..29, [ 0 ])
    assert_equal 11, call(:extend_line_run, pixels, 30, 0, 5, 1, 2, 180)
    assert_equal [ 20, 29 ], call(:longest_run, pixels, 30, 0, 0, 29, 180)
  end

  test "large staff cleanup restores a digit crossing a removed staff line" do
    pixels = "\xff".b * 3600
    paint(pixels, 60, 0..59, [ 48 ])
    paint(pixels, 60, [ 10 ], 30..59)
    cleaned = call(:cleaned_binary, pixels, 60, 0, 0, 60, 60, [ 48, 96, 144, 192, 240 ])
    assert_equal 0, cleaned.getbyte(48 * 60 + 10)
    assert_equal 255, cleaned.getbyte(48 * 60 + 20)
    unchanged = "\xff".b * 16
    call(:restore_strokes_through_line, unchanged, 4, 4, [ 0 ], [ "\x00".b * 4 ])
    call(:restore_strokes_through_line, unchanged, 4, 4, [ 3 ], [ "\x00".b * 4 ])
    assert_equal "\xff".b * 16, unchanged
  end

  test "connected components at image edges keep irregular bounds and separate isolated ink" do
    pixels = "\xff".b * 25
    paint(pixels, 5, [ 2 ], [ 0 ])
    paint(pixels, 5, 0..2, [ 1 ])
    paint(pixels, 5, [ 0 ], [ 2 ])
    paint(pixels, 5, [ 4 ], [ 4 ])
    assert_equal [ { x: 0, y: 0, width: 3, height: 3, area: 5 }, { x: 4, y: 4, width: 1, height: 1, area: 1 } ], call(:connected_components, pixels, 5, 5)
  end

  test "broken staff lines add a second system without losing the continuous first system" do
    width = 200
    pixels = "\xff".b * (width * 300)
    LINES.each { |y| paint(pixels, width, 10..180, [ y ]) }
    LINES.each do |y|
      [ 10, 50, 90, 130 ].each { |x| paint(pixels, width, x..x + 12, [ y + 150 ]) }
    end
    threshold, groups = call(:staff_groups_for_page, pixels, width, 300)
    assert_equal 180, threshold
    assert_equal [ LINES, LINES.map { |y| y + 150 } ], groups.map { |group| group.map { |line| line[:y] } }
  end

  test "incomplete systems reject short lines missing bar boundaries and missing fret events" do
    width = 200
    page = Struct.new(:height).new(160)
    lines = LINES.map { |y| { y: y } }
    pixels = "\xff".b * (width * 160)
    build = -> { call(:build_system, pixels, width, 160, page, 0, lines, 1, 1, [], nil) }
    LINES.each { |y| paint(pixels, width, 10..30, [ y ]) }
    assert_nil build.call
    LINES.each { |y| paint(pixels, width, 10..180, [ y ]) }
    assert_nil build.call
    paint(pixels, width, [ 10, 180 ], 20..116)
    @recognizer.stub(:raster_technique_texts, []) do
      @recognizer.stub(:raster_fingering_texts, []) do
        @recognizer.stub(:raster_events, []) { assert_nil build.call }
      end
    end
  end

  test "an unread glyph is a zero only when its ink fills a zero-sized ring, not a small mark" do
    width = 40
    height = 40
    binary = "\xff".b * (width * height)
    [ [ 2, 2, 10, 25 ], [ 15, 2, 10, 15 ] ].each do |x, y, w, h|
      (y...(y + h)).each { |row| (x...(x + w)).each { |column| binary.setbyte(row * width + column, 0) } }
    end
    large, small = call(:connected_components, binary, width, height).sort_by { |component| -component[:area] }
    assert_equal 250, large[:area]
    assert_equal 150, small[:area]
    assert call(:unread_small_zero?, small, nil, binary, width, [])
    refute call(:unread_small_zero?, large, nil, binary, width, [])
    refute call(:unread_small_zero?, small, "0", binary, width, [])
  end

  test "a staff whose lines are broken by digit gaps and specks is found, and one pass keeps the other's staves" do
    width = 400
    height = 200
    pixels = "\xff".b * (width * height)
    [ 40, 76, 112, 148, 184 ].each do |y|
      (10...390).each { |x| pixels.setbyte(y * width + x, 0) }
      [ 60..74, 140..159, 250..269, 50..50 ].each { |gap| gap.each { |x| pixels.setbyte(y * width + x, 255) } }
    end
    groups = call(:staff_groups_for_page, pixels, width, height).last
    assert_equal [ [ 40, 76, 112, 148, 184 ] ], groups.map { |group| group.map { |line| line[:y] } }

    line = ->(first) { (0...5).map { |index| { y: first + index * 36 } } }
    strict = [ line.(40), line.(120) ]
    relaxed = [ line.(40), line.(300) ]
    assert_equal [ 40, 120, 300 ], call(:merge_staff_groups, strict, relaxed).map { |group| group.first[:y] }
    assert_equal [ 40, 300 ], call(:merge_staff_groups, [ line.(40) ], relaxed).map { |group| group.first[:y] }
  end

  test "a two-measure final staff about a fifth of the page wide is built as a system" do
    width = 500
    height = 240
    pixels = "\xff".b * (width * height)
    lines = [ 40, 76, 112, 148, 184 ]
    lines.each { |y| (50...160).each { |x| pixels.setbyte(y * width + x, 0) } }
    [ 50, 105, 160 ].each { |x| (40..184).each { |y| pixels.setbyte(y * width + x, 0) } }
    recognizer = Tef2::PdfRasterRecognizer.new
    group = lines.map { |y| { y: y, x0: 0, x1: width - 1 } }
    page = Struct.new(:width, :height).new(width * 0.5, height * 0.5)
    stubs = { raster_events: [ { x: 60, notes: [] } ], raster_technique_texts: [], raster_fingering_texts: [] }
    system = nil
    recognizer.stub(:raster_events, stubs[:raster_events]) do
      recognizer.stub(:raster_technique_texts, []) do
        recognizer.stub(:raster_fingering_texts, []) do
          system = recognizer.send(:build_system, pixels, width, height, page, 0, group, 1.0, 1.0, [], nil)
        end
      end
    end
    assert system, "a 24% wide staff with barlines at both ends should not be dropped"
    assert_equal [ 50, 105, 160 ], system[:bars].map(&:round)
  end

  test "an unread thin stroke is a 1, while a ring or a wide mark is not" do
    width = 60
    height = 40
    binary = "\xff".b * (width * height)
    paint = ->(xs, ys) { xs.each { |x| ys.each { |y| binary.setbyte(y * width + x, 0) } } }
    paint.call((3..14), (5..10))
    paint.call((9..11), (5..29))
    paint.call((20..31), (5..29))
    (23..28).each { |x| (9..25).each { |y| binary.setbyte(y * width + x, 255) } }
    paint.call((40..56), (5..29))
    stroke, ring, wide = call(:connected_components, binary, width, height).sort_by { |component| component[:x] }
    assert call(:unread_one_shape?, stroke, binary, width)
    refute call(:unread_one_shape?, ring, binary, width)
    refute call(:unread_one_shape?, wide, binary, width)
  end

  test "line ink counts and runs match a pixel-by-pixel scan, gaps and all" do
    random = Random.new(7)
    ink = Tef2::PdfRasterRecognizer::INK_PATTERNS[180]
    200.times do
      row = Array.new(900) { random.rand < 0.5 ? random.rand(0..179) : random.rand(180..255) }.pack("C*")
      expected = reference_line_ink(row, 180)

      assert_equal expected, call(:line_ink, row, ink)
    end
  end

  test "line ink uses the threshold it is given" do
    row = [ 10, 200, 200, 10, 10 ].pack("C*")

    assert_equal [ 3, 5 ], call(:line_ink, row, Tef2::PdfRasterRecognizer::INK_PATTERNS[180])
    assert_equal [ 5, 5 ], call(:line_ink, row, Tef2::PdfRasterRecognizer::INK_PATTERNS[220])
    assert_equal [ 5, 5 ], reference_line_ink(row, 220)
  end

  private

  # The original per-pixel scan that line_ink replaces.
  def reference_line_ink(row, threshold)
    count = 0
    longest = 0
    run = 0
    last_ink = nil
    row.bytes.each_with_index do |value, x|
      next unless value < threshold

      count += 1
      run = last_ink && x - last_ink <= Tef2::PdfRasterRecognizer::LINE_BRIDGE_PX ? run + (x - last_ink) : 1
      last_ink = x
      longest = run if run > longest
    end
    [ count, longest ]
  end
end
