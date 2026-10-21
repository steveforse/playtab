require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterLabelTest < ActiveSupport::TestCase
  Page = Struct.new(:height)
  Status = Struct.new(:success?)
  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def grid(left = 20)
    { left: left, right: left + 20, top: 80, bottom: 60 }
  end

  def paint(pixels, xs, ys)
    ys.each { |y| xs.each { |x| pixels.setbyte(y * 200 + x, 0) } }
  end

  def row(text, x: 10, y: 10, confidence: 95)
    [ 5, 1, 1, 1, 1, 1, x, y, 10, 12, confidence, text ].join("\t") + "\n"
  end

  test "diagram OCR reads the longest chord prefix and ignores missing bands noise and invalid rows" do
    pixels = "\xff".b * 40_000
    paint(pixels, 20..22, 6..10)
    paint(pixels, 42..44, 6..10)
    paint(pixels, 6..40, [ 6 ])
    paint(pixels, 140..144, 6..10)
    output = "header\nshort\n" + row("G") + row("Mai", x: 30) + row("noise", x: 50) + row("noise", y: 178) +
      row("C", y: 94) + row("C", y: 260) + row("bad", confidence: -1) + row(" ")
    Dir.mktmpdir do |directory|
      Tef2::PdfCommand.stub(:capture3, [ output, "", Status.new(true) ]) do
        labels = @recognizer.send(:raster_diagram_labels, [ grid, grid(100), grid(140) ], [ [], [], [] ], Page.new(100), pixels, 200, 1, 1, directory)
        assert_equal [ { x: 32.5, y: 92.0, text: "G Maj" } ], labels
        atlas = Vips::Image.new_from_file(File.join(directory, "chord-labels.png"))
        assert_equal [ 255 ], atlas.getpoint(0, 0)
        assert_equal [ 0 ], atlas.getpoint(44, 0)
      end
      Tef2::PdfCommand.stub(:capture3, [ "", "failed", Status.new(false) ]) do
        assert_empty @recognizer.send(:raster_diagram_labels, [ grid ], [ [] ], Page.new(100), pixels, 200, 1, 1, directory)
      end
    end
    assert_empty @recognizer.send(:raster_diagram_labels, [ grid ], [ [] ], Page.new(100), pixels, 200, 1, 1, nil)
    assert_empty @recognizer.send(:raster_diagram_labels, [], [], Page.new(100), pixels, 200, 1, 1, "unused")
  end

  test "the label band discards blank crops and barre-only ink" do
    blank = "\xff".b * 40_000
    assert_nil @recognizer.send(:raster_diagram_label_band, grid, [], [ grid ], Page.new(100), blank, 200, 1, 1)
    assert_nil @recognizer.send(:raster_diagram_label_band, grid(300), [], [ grid(300) ], Page.new(100), blank, 200, 1, 1)
    paint(blank, 6..40, [ 8 ])
    assert_nil @recognizer.send(:raster_diagram_label_band, grid, [], [ grid ], Page.new(100), blank, 200, 1, 1)
    assert_empty @recognizer.send(:raster_diagram_barre_runs, "\xff".b * 150 + "\x00".b * 20, 0, 50, 20)
  end

  test "a label reaching the band bottom keeps its whole height while marker boxes mask their ink" do
    pixels = "\xff".b * 40_000
    paint(pixels, 42..44, 4..18)
    band = @recognizer.send(:raster_diagram_label_band, grid, [], [ grid ], Page.new(100), pixels, 200, 1, 1)
    assert_equal [ 4, 18, 15, 3 ], band.values_at(:top, :bottom, :rows, :columns)
    marker = { box: [ 42, 4, 3, 15 ] }
    assert_not @recognizer.send(:raster_diagram_pixel_ink?, pixels, 200, 42, 4, [ marker ])
    assert @recognizer.send(:raster_diagram_pixel_ink?, pixels, 200, 42, 4, [])
    assert_not @recognizer.send(:raster_diagram_pixel_ink?, pixels, 200, 41, 4, [])
  end
end
