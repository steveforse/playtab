require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterSignatureTest < ActiveSupport::TestCase
  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def system(**changes)
    { pixel_line_pixels: [ 30, 54, 78, 102, 126 ], pixel_x0: 10,
      bars: [ 10, 100 ], events: [ { x: 40 } ] }.merge(changes)
  end

  test "a readable signature uses OCR while an invalid pair falls back to stacked shapes" do
    @recognizer.stub(:raster_signature_digit, ->(*args) { args.last == "numerator" ? 6 : 8 }) do
      @recognizer.stub(:stacked_signature_digits, ->(*) { flunk "Readable signature should not need fallback" }) do
        assert_equal({ numerator: 6, denominator: 8 }, @recognizer.send(:detect_raster_time_signature, nil, 200, system, nil))
      end
    end
    @recognizer.stub(:raster_signature_digit, 9) do
      [ [ 3, 4 ], [ nil, nil ], [ 9, 4 ], [ 4, 16 ] ].each do |pair|
        @recognizer.stub(:stacked_signature_digits, pair) do
          result = @recognizer.send(:detect_raster_time_signature, nil, 200, system, nil)
          pair == [ 3, 4 ] ? assert_equal({ numerator: 3, denominator: 4 }, result) : assert_nil(result)
        end
      end
    end
    assert_nil @recognizer.send(:detect_raster_time_signature, nil, 200, system(pixel_line_pixels: []), nil)
  end

  test "aligning the opening measure never crosses the next bar or moves its boundary backward" do
    [ [ 40, 34 ], [ 12, 10 ], [ 120, 10 ] ].each do |event, expected|
      score_system = system(events: [ { x: event } ])
      @recognizer.send(:align_first_raster_measure, score_system)
      assert_equal [ expected, 100 ], score_system[:bars]
    end
    assert_nil @recognizer.send(:align_first_raster_measure, nil)
    assert_nil @recognizer.send(:align_first_raster_measure, system(bars: [ 10 ]))
    assert_nil @recognizer.send(:align_first_raster_measure, system(events: []))
  end

  test "touching signature digits split only when each side keeps a meaningful height" do
    assert_equal [ [ 0, 9 ], [ 11, 20 ] ], @recognizer.send(:split_touching_band, [ [ 0, 20 ] ], 10)
    assert_equal [ [ 0, 20 ] ], @recognizer.send(:split_touching_band, [ [ 0, 20 ] ], 2)
  end

  test "open signature digits distinguish their feet and permit blank rows" do
    two = Array.new(10) { |row| Array.new(10) { |column| row < 2 || row >= 8 || column == 9 - row } }
    four = Array.new(10) { Array.new(10) { |column| column == 8 } }
    three = Array.new(10) { |row| Array.new(10) { |column| column == 9 || ([ 0, 1, 4, 5, 8, 9 ].include?(row) && column >= 4) } }
    assert_equal 2, @recognizer.send(:signature_digit_shape, two)
    assert_equal 4, @recognizer.send(:signature_digit_shape, four)
    assert_equal 3, @recognizer.send(:signature_digit_shape, three)
    three[2] = Array.new(10, false)
    assert_equal 3, @recognizer.send(:signature_digit_shape, three)
  end

  test "stacked signature recovery reads two ink bands and rejects blank or incomplete ink" do
    width = 100
    pixels = "\xff".b * (width * 160)
    [ 10, 58 ].each do |top|
      (top...(top + 24)).each do |y|
        (20..29).each { |x| pixels.setbyte(y * width + x, 0) if x >= 27 || y == top + 14 }
      end
    end
    assert_equal [ 4, 4 ], @recognizer.send(:stacked_signature_digits, pixels, width, 10, 40,
                                           [ 30, 54, 78, 102, 126 ], 1, nil)
    assert_nil @recognizer.send(:stacked_signature_digits, "\xff".b * (width * 160), width, 10, 40,
                                [ 30, 54, 78, 102, 126 ], 1, nil)
    pixels[58 * width, 24 * width] = "\xff".b * (24 * width)
    assert_nil @recognizer.send(:stacked_signature_digits, pixels, width, 10, 40,
                                [ 30, 54, 78, 102, 126 ], 1, nil)
  end
end
