require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterEventsTest < ActiveSupport::TestCase
  LINES = [ 18, 42, 66, 90, 114 ].freeze
  Page = Struct.new(:height)

  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def component(x: 100, y: 8, width: 12, height: 20)
    { x: x, y: y, width: width, height: height, area: width * height, ocr_confidence: 95 }
  end

  def events(components, values, gray: false, &ink)
    binary = "\xff".b * (300 * 123)
    components.each do |item|
      item[:height].times do |row|
        item[:width].times do |column|
          binary.setbyte((item[:y] + row) * 300 + item[:x] + column, 0) if !ink || ink.call(row, column, item)
        end
      end
    end
    @recognizer.stub(:cleaned_binary, binary) do
      @recognizer.stub(:connected_components, components) do
        @recognizer.stub(:ocr_components, values) do
          @recognizer.stub(:raster_glyph_groups, []) do
            @recognizer.send(:raster_events, binary, 300, 123, 0, 299, 18, 114, LINES, [ 0, 299 ], Page.new(150), 1, 1, nil,
                             ocr_threshold: gray ? Tef2::PdfRasterRecognizer::GRAY_OCR_PIXEL : Tef2::PdfRasterRecognizer::OCR_PIXEL)
          end
        end
      end
    end
  end

  test "ordinary frets on different strings at one column become a chord" do
    result = events([ component, component(x: 101, y: 32) ], [ "2", "4" ])
    assert_equal 1, result.length
    assert_equal [ [ 0, 2 ], [ 1, 4 ] ], result.first[:notes].map { |note| note.values_at(:string, :fret) }
    assert_empty events([ component(y: 20) ], [ "2" ])
    assert_empty events([ component(width: 8, height: 10) ], [ nil ])
  end

  test "unread technique letters never produce fallback zero notes" do
    assert_empty events([ component ], [ nil ]) { |r, c, item| c < 2 || c >= item[:width] - 2 || r.between?(9, 10) }
    result = events([ component ], [ "6" ]) { |r, c, item| r < 2 || r >= item[:height] - 2 || c < 2 || c >= item[:width] - 2 }
    assert_equal 0, result.first[:notes].first[:fret]
    assert result.first[:notes].first[:fallback_zero]
  end

  test "gray scans recover a zero from middle-heavy ink and suppress stacked signature glyphs" do
    result = events([ component(width: 10, height: 22, y: 7) ], [ "6" ], gray: true) { |r, c, _| r.between?(10, 12) || c == 0 }
    assert_equal 0, result.first[:notes].first[:fret]
    assert_empty events([ component(x: 10), component(x: 10, y: 32) ], [ "2", "4" ])
  end

  test "grace recovery replaces its ordinary reading and drops a stem artifact on the next string" do
    result = events([ component(width: 8, height: 16, y: 10), component(x: 130), component(x: 102, y: 33) ],
                    [ "4", "2", "2" ], gray: true)
    assert_equal 2, result.length
    assert result.first[:notes].first[:grace]
    assert_equal "pull-off", result.first[:notes].first[:grace_technique]
    assert_equal [ 0, 0 ], result.flat_map { |event| event[:notes].map { |note| note[:string] } }
  end
end
