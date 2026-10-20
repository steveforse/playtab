require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterDiagramTest < ActiveSupport::TestCase
  Page = Struct.new(:height)

  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def call(method, *args)
    @recognizer.send(method, *args)
  end

  test "reads a synthetic scanned chord grid and all five fret dots without corpus files" do
    width = 400
    pixels = "\xff".b * (width * 400)
    [ 80, 100, 120, 140, 160 ].each do |row|
      3.times { |offset| (80..160).each { |x| pixels.setbyte((row + offset) * width + x, 0) } }
    end
    [ 80, 100, 120, 140, 160 ].each do |column|
      (80..162).each { |y| pixels.setbyte(y * width + column, 0) }
      (107..113).each { |y| (column - 3..column + 3).each { |x| pixels.setbyte(y * width + x, 0) } }
    end
    # A full staff line and an overly wide isolated stroke are not diagram bars.
    (0..350).each { |x| pixels.setbyte(250 * width + x, 0) }
    (200..300).each { |x| pixels.setbyte(300 * width + x, 0) }
    diagrams = call(:raster_chord_diagrams, pixels, width, 400, Page.new(100), 0.25, 0.25, [ { text: "G Maj", x: 30, y: 90 } ])
    assert_equal [ { name: "G Maj", strings: [ 2, 2, 2, 2, 2, -1 ], first_fret: 1, confidence: "high" } ], diagrams
    assert_empty call(:raster_chord_diagrams, "\xff".b * 160_000, width, 400, Page.new(100), 0.25, 0.25, [])
    assert_empty call(:raster_chord_diagrams, pixels, width, 400, Page.new(100), 0.25, 0.25, [])
  end

  test "vertical spans select the longest run including one ending at the image boundary" do
    pixels = "\xff".b * 100
    [ 0, 1, 4, 5, 6, 7, 9 ].each { |y| pixels.setbyte(y * 10 + 5, 0) }
    assert_equal [ 4, 7, 4 ], call(:raster_vertical_span, pixels, 10, 5, -3, 20)
    assert_equal [ 9, 9, 1 ], call(:raster_vertical_span, pixels, 10, 5, 8, 20)
    assert_nil call(:raster_vertical_span, pixels, 10, 4, 0, 9)
    assert_equal [ 0, 9, 10 ], call(:raster_vertical_span, "\x00".b * 100, 10, 5, 0, 9)
  end

  test "row runs stay inside the image and cover the full connected ink" do
    pixels = "\xff\xff\x00\x00\x00\xff\x00\x00\xff\xff".b
    assert_equal [ 2, 4 ], call(:raster_row_run, pixels, 10, 0, 3)
    assert_equal [ 0, 9 ], call(:raster_row_run, "\x00".b * 10, 10, 0, 0)
    [ -1, 10, 1, 5 ].each { |x| assert_nil call(:raster_row_run, pixels, 10, 0, x) }
    assert_equal [ [ 2, 4 ] ], call(:raster_ink_runs, pixels, 3)
    assert_empty call(:raster_ink_runs, "\xff".b * 10, 1)
  end

  test "matching separated arcs merge into an open-string marker while narrow noise is dropped" do
    runs = [ [ 10, 13 ], [ 9, 14 ], nil, [ 10, 13 ], [ 10, 13 ], nil, [ 30, 33 ], [ 30, 33 ], nil, [ 50, 50 ] ]
    assert_equal [ { first_y: 20, rows: 5, first_x: 9, width: 6 },
                   { first_y: 26, rows: 2, first_x: 30, width: 4 } ], call(:raster_row_blobs, runs, 20, 2)
    assert_empty call(:raster_row_blobs, [ [ 0, 1 ] ], 0, 2)
    separated = [ [ 10, 13 ], [ 10, 13 ] ] + Array.new(15) + [ [ 10, 13 ], [ 10, 13 ] ]
    assert_equal 2, call(:raster_row_blobs, separated, 0, 2).length
    assert_equal 2, call(:raster_row_blobs, [ [ 10, 13 ], [ 10, 13 ], nil, [ 10, 20 ], [ 10, 20 ] ], 0, 2).length
  end

  test "a small blob centered on a diagram string becomes one dot" do
    grid = { bottom: 60, top: 80, columns: [ 10, 14, 18, 22, 26 ] }
    blob = { first_x: 9, first_y: 24, width: 3, rows: 3 }
    dots = call(:raster_diagram_blob_dots, blob, grid, Page.new(100), 1, 1)
    assert_equal [ { x: 10.0, y: 75.0, width: 3, height: 3, box: [ 7, 22, 7, 7 ] } ], dots
    [ { rows: 1 }, { rows: 7 }, { first_y: 50 }, { width: 1 }, { first_x: 40 } ].each do |changes|
      assert_empty call(:raster_diagram_blob_dots, blob.merge(changes), grid, Page.new(100), 1, 1)
    end
  end

  test "a thick barre inside the fret grid becomes a dot on each string" do
    grid = { bottom: 60, top: 80, columns: [ 10, 14, 18, 22, 26 ] }
    blob = { first_x: 9, first_y: 24, width: 20, rows: 6 }
    dots = call(:raster_diagram_blob_dots, blob, grid, Page.new(100), 1, 1)
    assert_equal grid[:columns], dots.map { |dot| dot[:x] }
    assert_equal [ 72.0 ], dots.map { |dot| dot[:y] }.uniq
    assert_empty call(:raster_diagram_blob_dots, blob.merge(rows: 5), grid, Page.new(100), 1, 1)
    assert_empty call(:raster_diagram_blob_dots, blob.merge(first_y: 14), grid, Page.new(100), 1, 1)
  end

  test "diagram label correction allows one edit but refuses unrelated words" do
    [ [ "Maj", "Maj" ], [ "Ma", "Maj" ], [ "Maje", "Maj" ], [ "Mja", "Ma" ], [ "Mj", "Maj" ], [ "Mai", "Maj" ] ].each do |word, candidate|
      assert call(:chord_label_close?, word, candidate), "#{word} / #{candidate}"
    end
    [ [ "M", "Maj" ], [ "xyz", "Maj" ], [ "Majjj", "Maj" ] ].each do |word, candidate|
      assert_not call(:chord_label_close?, word, candidate)
    end
    assert_equal "", call(:raster_diagram_label_name, "H Mai")
    assert_equal "", call(:raster_diagram_label_name, "")
  end

  test "a label band drops the neighbouring grid's label, which is centred over that grid" do
    width = 200
    fill = lambda do |pixels, x0, x1, y0, y1|
      (y0..y1).each { |y| (x0..x1).each { |x| pixels.setbyte(y * width + x, 0) } }
    end
    # Two grids 26 pt apart: the first grid's margin band reaches into the second grid's label.
    first = { left: 30.0, right: 46.0, top: 150.0, bottom: 130.0, columns: [ 30.0, 46.0 ] }
    second = { left: 56.0, right: 72.0, top: 150.0, bottom: 130.0, columns: [ 56.0, 72.0 ] }
    pixels = "\xff".b * (width * 200)
    fill.call(pixels, 36, 40, 38, 44)
    fill.call(pixels, 53, 60, 38, 44)
    band = call(:raster_diagram_label_band, first, [], [ first, second ], Page.new(200), pixels, width, 1, 1)
    assert_equal [ 36, 5, 38, 44 ], band.values_at(:left, :width, :top, :bottom)
    assert_includes band[:hidden], 38 * width + 55
    assert_equal [ 53, 8, 38, 44 ], call(:raster_diagram_label_band, second, [], [ first, second ], Page.new(200), pixels, width, 1, 1).values_at(:left, :width, :top, :bottom)

    only_neighbour = "\xff".b * (width * 200)
    fill.call(only_neighbour, 53, 60, 38, 44)
    assert_nil call(:raster_diagram_label_band, first, [], [ first, second ], Page.new(200), only_neighbour, width, 1, 1)
  end

  test "label components are grouped by touching ink and reported in band-local cells" do
    mask = [
      true, true, false, false,
      false, false, false, true,
      false, false, false, true
    ]
    components = call(:raster_band_components, mask, 4, 3)
    assert_equal [ [ 0, 1 ], [ 3, 3 ] ], components.map { |component| [ component[:left], component[:right] ] }
    assert_equal [ [ 0, 1 ], [ 7, 11 ] ], components.map { |component| component[:cells].sort.minmax }
    assert_empty call(:raster_band_components, [ false ] * 4, 2, 2)
  end

  test "thin fret bars retain both edges and stacks widen to cover overlapping bars" do
    rows = [ [ 20, 40, 10 ], [ 19, 41, 15 ], [ 18, 42, 20 ] ]
    stacks = call(:raster_diagram_stacks, rows, 1, 1)
    assert_equal 1, stacks.length
    assert_equal [ 18, 42 ], stacks.first.values_at(:x0, :x1)
    segments = call(:raster_diagram_bar_segments, Page.new(100), stacks.first, 1, 1)
    assert_equal 6, segments.length
    assert_equal [ 20, 90.0, 41, 90.0 ], segments.first
    assert_equal [ 20, 88.5, 41, 88.5 ], segments[1]
    assert_empty call(:raster_diagram_string_segments, "\xff".b * 10_000, 100, Page.new(100), stacks.first, 1, 1)
    grid = { top: 200, bottom: 180, columns: [ 20 ] }
    assert_empty call(:raster_diagram_dots, grid, Page.new(100), "\xff".b * 10_000, 100, 1, 1)
    @recognizer.stub(:raster_diagram_segments, [ [ 10, 10, 10, 34 ] ]) do
      assert_empty call(:raster_chord_diagrams, "\xff".b * 10_000, 100, 100, Page.new(100), 1, 1, [])
    end
  end
end
