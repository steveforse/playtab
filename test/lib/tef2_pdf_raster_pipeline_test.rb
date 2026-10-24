require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterPipelineTest < ActiveSupport::TestCase
  Status = Struct.new(:success?)

  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def ocr_row(text, x: 70, y: 70, confidence: 95)
    [ 5, 1, 1, 1, 1, 1, x, y, 10, 12, confidence, text ].join("\t") + "\n"
  end

  def component(overrides = {})
    { x: 4, y: 4, width: 12, height: 20, area: 100 }.merge(overrides)
  end

  test "pages wider than a letter sheet render at the letter pixel scale" do
    assert_equal 300, @recognizer.send(:render_dpi, 612)
    assert_equal 300, @recognizer.send(:render_dpi, nil)
    assert_equal 74, @recognizer.send(:render_dpi, 2480)
    assert_equal 300, @recognizer.send(:render_dpi, 612 * 1.25)
  end

  test "raster rendering requires the page and reports the converter error" do
    Dir.mktmpdir do |directory|
      # pdftoppm pads the page number to the document's page count (11 pages here).
      File.binwrite(File.join(directory, "page-1-01.png"), "image")
      calls = []
      @recognizer.stub(:deskew_page, ->(path) { calls << File.basename(path) }) do
        Tef2::PdfCommand.stub(:capture3, [ "", "", Status.new(true) ]) do
          assert_equal "page-1-01.png", File.basename(@recognizer.send(:render_page, "input.pdf", directory, 1))
          assert_equal [ "page-1-01.png" ], calls
          error = assert_raises(Tef2::PdfRasterRecognizer::Error) { @recognizer.send(:render_page, "input.pdf", directory, 2) }
          assert_equal "The PDF pages could not be rasterized.", error.message
        end
        Tef2::PdfCommand.stub(:capture3, [ "", " broken PDF \n", Status.new(false) ]) do
          error = assert_raises(Tef2::PdfRasterRecognizer::Error) { @recognizer.send(:render_page, "input.pdf", directory, 1) }
          assert_equal "The PDF pages could not be rasterized: broken PDF.", error.message
        end
      end
    end
  end

  test "deskew leaves a page untouched when tools fail or the angle is outside the correction range" do
    @recognizer.stub(:system, false) do
      assert_equal 0.0, @recognizer.send(:deskew_page, "page.png")
    end
    @recognizer.stub(:estimated_skew, 1.0) do
      @recognizer.stub(:system, true) do
        Tef2::PdfCommand.stub(:capture3, [ "", "error", Status.new(false) ]) do
          assert_equal 0.0, @recognizer.send(:deskew_page, "page.png")
        end
        [ 0.1, 9.0, -9.0 ].each do |angle|
          Tef2::PdfCommand.stub(:capture3, [ "100 200 #{angle}", "", Status.new(true) ]) do
            assert_equal 0.0, @recognizer.send(:deskew_page, "page.png")
          end
        end
      end
    end
  end

  test "deskew does not run ImageMagick for a lean within the gate" do
    @recognizer.stub(:system, true) do
      Tef2::PdfCommand.stub(:capture3, ->(*) { raise "ImageMagick should not run" }) do
        @recognizer.stub(:estimated_skew, 0.05) do
          assert_equal 0.0, @recognizer.send(:deskew_page, "page.png")
        end
      end
    end
  end

  test "the lean estimate is within the gate for level staff lines and past it for a tilted page" do
    Dir.mktmpdir do |directory|
      staff = (Vips::Image.black(800, 800) + 255).cast(:uchar)
      5.times { |index| staff = staff.draw_rect([ 0 ], 100, 300 + index * 40, 600, 12) }
      level_path = File.join(directory, "level.png")
      staff.write_to_file(level_path)
      radians = 2.5 * Math::PI / 180
      tilted_path = File.join(directory, "tilted.png")
      center = [ 400.0, 400.0 ]
      staff.affine([ Math.cos(radians), -Math.sin(radians), Math.sin(radians), Math.cos(radians) ],
        idx: -center[0], idy: -center[1], odx: center[0], ody: center[1], oarea: [ 0, 0, 800, 800 ],
        background: [ 255.0 ]).write_to_file(tilted_path)

      assert_operator @recognizer.send(:estimated_skew, level_path).abs, :<=, Tef2::PdfRasterRecognizer::DESKEW_GATE
      assert_operator @recognizer.send(:estimated_skew, tilted_path).abs, :>, Tef2::PdfRasterRecognizer::DESKEW_GATE
    end
  end

  test "deskew preserves the original extent and reports only a successful correction" do
    [ true, false ].each do |success|
      calls = []
      @recognizer.stub(:estimated_skew, 1.0) do
        @recognizer.stub(:system, true) do
          Tef2::PdfCommand.stub(:capture3, ->(*args) {
            calls << args
            calls.length == 1 ? [ "100 200 -2.5", "", Status.new(true) ] : [ "", "", Status.new(success) ]
          }) do
            assert_equal(success ? -2.5 : 0.0, @recognizer.send(:deskew_page, "page.png"))
          end
        end
      end
      assert_equal "100x200", calls.last[calls.last.index("-extent") + 1]
      assert_equal "page.png", calls.last.last
    end
  end

  test "flags uncertain OCR overrides but keeps confident digits and shape-only zeroes" do
    assert_not @recognizer.send(:uncertain_digit?, { source: :glyph, text: "0" })
    assert_not @recognizer.send(:uncertain_digit?, { source: :component, text: "0", read_as: nil, fallback_zero: true })
    assert @recognizer.send(:uncertain_digit?, { source: :component, text: "0", read_as: "8", fallback_zero: true })
    assert_not @recognizer.send(:uncertain_digit?, { source: :component, text: "0", read_as: "0", fallback_zero: true })
    assert @recognizer.send(:uncertain_digit?, { source: :component, text: "7", read_as: "7" })
    assert @recognizer.send(:uncertain_digit?, { source: :component, text: "7", read_as: "7", component: { ocr_confidence: 20 } })
    assert @recognizer.send(:uncertain_digit?, { source: :component, text: "7", read_as: "1", component: { ocr_confidence: 95 } })
    assert_not @recognizer.send(:uncertain_digit?, { source: :component, text: "7", read_as: "7", component: { ocr_confidence: 95 } })
  end

  test "only infers zero for suitably sized ink centered on a string line" do
    lines = [ 14, 38, 62, 86, 110 ]
    assert @recognizer.send(:zero_candidate?, component, 0, lines)
    [ { width: 9 }, { width: 25 }, { height: 17 }, { height: 31 }, { area: 79 }, { y: 200 } ].each do |change|
      assert_not @recognizer.send(:zero_candidate?, component(change), 0, lines)
    end
    assert_equal "0", @recognizer.send(:raster_component_value, "8", component, 0, lines)
    assert_equal "6", @recognizer.send(:raster_component_value, "6", component, 0, lines)
    assert_equal "8", @recognizer.send(:raster_component_value, "8", component(width: 2), 0, lines)
    assert_nil @recognizer.send(:raster_component_value, nil, component(width: 2), 0, lines)
  end

  test "matches glyph groups by row and excludes their right boundary" do
    groups = [ { row: 0, x0: 10, x1: 20 }, { row: 1, x0: 10, x1: 20 } ]
    assert_equal groups[1], @recognizer.send(:glyph_group_for_component, groups, component(x: 10), 1)
    assert_nil @recognizer.send(:glyph_group_for_component, groups, component(x: 9), 0)
    assert_nil @recognizer.send(:glyph_group_for_component, groups, component(x: 20), 0)
  end

  test "grid OCR rejects malformed low-confidence non-digit and out-of-atlas rows" do
    components = [ component, component(x: 20) ]
    pixels = "\xff".b * (40 * 40)
    output = "header\nshort\n" + ocr_row("8", confidence: 5) + ocr_row("H") + ocr_row("9", x: 10_000) + ocr_row("7") + ocr_row("4", x: 230)
    Dir.mktmpdir do |directory|
      Tef2::PdfCommand.stub(:capture3, [ output, "", Status.new(true) ]) do
        values = @recognizer.send(:grid_ocr_components, components, directory, pixels, 40, 0, 0, 128)
        assert_equal [ "7", "4" ], values
        assert_equal [ 95.0, 95.0 ], components.map { |item| item[:ocr_confidence] }
        assert File.file?(File.join(directory, "glyph-atlas.png"))
      end
      Tef2::PdfCommand.stub(:capture3, [ "", "unavailable", Status.new(false) ]) do
        assert_equal [ nil, nil ], @recognizer.send(:grid_ocr_components, components, directory, pixels, 40, 0, 0, 128)
      end
    end
    assert_empty @recognizer.send(:grid_ocr_components, [], nil, nil, nil, nil, nil, 128)
  end

  test "only retries unread components tall enough to be tab digits" do
    components = [ component, component(height: 18), component(height: 10) ]
    calls = []
    @recognizer.stub(:grid_ocr_components, [ "2", nil, nil ]) do
      @recognizer.stub(:read_component_batch, ->(batch, first, values, *) { calls << batch; values[first] = "6" }) do
        assert_equal [ "2", "6", nil ], @recognizer.send(:ocr_components, components, nil, nil, nil, nil, nil, min_height: 14)
      end
    end
    assert_equal [ [ components[1] ] ], calls
    assert_empty @recognizer.send(:ocr_components, [], nil, nil, nil, nil, nil)
  end

  test "stacked OCR keeps only confident single digits and writes at the requested offset" do
    components = [ component ]
    pixels = "\xff".b * (40 * 40)
    output = "header\nshort\n" + ocr_row("8", confidence: 5) + ocr_row("H") + ocr_row("12") + ocr_row("9", y: 10_000) + ocr_row("6")
    Dir.mktmpdir do |directory|
      values = Array.new(4)
      Tef2::PdfCommand.stub(:capture3, [ output, "", Status.new(true) ]) do
        @recognizer.send(:read_component_batch, components, 3, values, directory, pixels, 40, 0, 0, 128)
      end
      assert_equal [ nil, nil, nil, "6" ], values
      assert_equal 95.0, components.first[:ocr_confidence]
      Tef2::PdfCommand.stub(:capture3, [ "", "unavailable", Status.new(false) ]) do
        @recognizer.send(:read_component_batch, components, 0, values, directory, pixels, 40, 0, 0, 128)
      end
      assert_equal [ nil, nil, nil, "6" ], values
    end
  end

  test "stacked OCR copies dark glyph pixels into the atlas" do
    pixels = "\x00".b * (40 * 40)
    Dir.mktmpdir do |directory|
      Tef2::PdfCommand.stub(:capture3, [ "header\n" + ocr_row("2"), "", Status.new(true) ]) do
        values = [ nil ]
        @recognizer.send(:read_component_batch, [ component ], 0, values, directory, pixels, 40, 0, 0, 128)
        assert_equal [ "2" ], values
        atlas = Vips::Image.new_from_file(File.join(directory, "glyph-atlas.png"))
        assert_equal [ 0.0 ], atlas.getpoint(80, 80)
      end
    end
  end

  test "groups reliable neighboring words into phrases before classifying chord labels" do
    texts = [
      { text: "Key", x: 0, y: 100, width: 10, confidence: 95, word: true },
      { text: "of", x: 12, y: 100, width: 10, confidence: 95, word: true },
      { text: "G", x: 24, y: 100, width: 10, confidence: 95, word: true },
      { text: "C", x: 70, y: 100, width: 10, confidence: 95, word: true },
      { text: "Am", x: 0, y: 80, width: 10, confidence: 20, word: true },
      { text: "D", x: 0, y: 60, width: 10, confidence: 95, word: false }
    ]
    phrases = @recognizer.send(:confident_texts, texts) { |label| label == "C" }
    assert_equal [ "C" ], phrases.map { |phrase| phrase[:text] }
    assert_equal "Key of G", @recognizer.send(:confident_texts, texts) { true }.first[:text]
  end

  test "recognizes lyric headings and keeps fingering rows separate from lyrics and chords" do
    [ "LYRICS & CHORDS:", "Lyrics and chords", "Lyrics" ].each { |label| assert @recognizer.send(:lyric_heading?, label) }
    assert_not @recognizer.send(:lyric_heading?, "Lyric verse")
    assert @recognizer.send(:fingering_letters?, "t i m t")
    [ "", "G C D", "Sing along", "t im" ].each { |label| assert_not @recognizer.send(:fingering_letters?, label) }
    assert_nil @recognizer.send(:join_raster_lyrics, [ { text: " " } ])
    assert_equal "Sing along\nAgain", @recognizer.send(:join_raster_lyrics, [ { text: " Sing  along " }, { text: "Again" } ])
  end

  test "glyph atlas OCR rejects noise and maps digits to their original glyph groups" do
    groups = [ { x0: 4, x1: 16, row: 0 }, { x0: 20, x1: 32, row: 0 } ]
    pixels = "\xff".b * (40 * 40)
    output = "header\nshort\n" + ocr_row("H") + ocr_row("8", confidence: 5) + ocr_row("9", x: 10_000) + ocr_row("2", x: 150) + ocr_row("7", x: 470)
    Dir.mktmpdir do |directory|
      Tef2::PdfCommand.stub(:capture3, [ output, "", Status.new(true) ]) do
        assert_equal [ "2", "7" ], @recognizer.send(:ocr_glyph_groups, groups, pixels, 40, 0, [ 20 ], directory)
      end
      Tef2::PdfCommand.stub(:capture3, [ "", "unavailable", Status.new(false) ]) do
        assert_equal [ nil, nil ], @recognizer.send(:ocr_glyph_groups, groups, pixels, 40, 0, [ 20 ], directory)
      end
    end
    assert_empty @recognizer.send(:ocr_glyph_groups, [], nil, nil, nil, nil, nil)
  end

  test "signature OCR retries unsuccessful and unreadable thresholds before accepting a digit" do
    pixels = "\xff".b * (20 * 20)
    calls = 0
    outputs = [ [ "", "missing", Status.new(false) ], [ "noise", "", Status.new(true) ], [ "4", "", Status.new(true) ] ]
    Dir.mktmpdir do |directory|
      Tef2::PdfCommand.stub(:capture3, ->(*) { value = outputs[calls]; calls += 1; value }) do
        assert_equal 4, @recognizer.send(:raster_signature_digit, pixels, 20, 0, 0, 19, 19, directory, "denominator")
      end
      assert_equal 3, calls
      Tef2::PdfCommand.stub(:capture3, [ "", "", Status.new(true) ]) do
        assert_nil @recognizer.send(:raster_signature_digit, pixels, 20, 0, 0, 19, 19, directory, "unknown")
      end
    end
    assert_nil @recognizer.send(:raster_signature_digit, pixels, 20, 20, 0, 19, 19, nil, "invalid")
  end

  test "ring and technique shapes distinguish a zero from an H without OCR" do
    width = 12
    height = 20
    ring = Array.new(height) { |row| Array.new(width) { |column| row < 2 || row >= height - 2 || column < 2 || column >= width - 2 } }
    h = Array.new(height) { |row| Array.new(width) { |column| column < 2 || column >= width - 2 || row.between?(9, 10) } }
    pixels = ->(grid) { grid.flatten.map { |ink| ink ? 0 : 255 }.pack("C*") }
    bounds = component(x: 0, y: 0, width: width, height: height)
    assert @recognizer.send(:ring_zero_shape?, bounds, pixels.call(ring), width)
    assert_not @recognizer.send(:technique_letter_shape?, bounds, pixels.call(ring), width, [])
    assert_not @recognizer.send(:ring_zero_shape?, bounds, pixels.call(h), width)
    assert @recognizer.send(:technique_letter_shape?, bounds, pixels.call(h), width, [])
    assert_equal 1, @recognizer.send(:enclosed_regions, ring).length
    assert_empty @recognizer.send(:enclosed_regions, h)
  end

  test "classifies stacked signature holes and rejects undersized shapes" do
    assert_nil @recognizer.send(:signature_digit_shape, Array.new(4) { Array.new(4, true) })
    eight = Array.new(20) { |row| Array.new(12) { |column| row < 2 || row >= 18 || row.between?(9, 10) || column < 2 || column >= 10 } }
    six = Array.new(20) { |row| Array.new(12) { |column| row <= 10 || row >= 18 || column < 2 || column >= 10 } }
    four = Array.new(20) { |row| Array.new(12) { |column| row < 2 || row.between?(9, 10) || column < 2 || (column >= 10 && row <= 10) } }
    assert_equal 8, @recognizer.send(:signature_digit_shape, eight)
    assert_equal 6, @recognizer.send(:signature_digit_shape, six)
    assert_equal 4, @recognizer.send(:signature_digit_shape, four)
  end

  test "ignores short or scattered horizontal ink and merges adjacent staff-line rows" do
    width = 100
    height = 12
    pixels = "\xff".b * (width * height)
    [ 2, 3, 9 ].each { |row| width.times { |column| pixels.setbyte(row * width + column, 0) } }
    20.times { |column| pixels.setbyte(5 * width + column, 0) }
    # Short pieces of ink separated by gaps wider than a bridged line gap are scattered, not a line.
    100.times { |column| pixels.setbyte(7 * width + column, 0) if (column % 50) < 4 }
    assert_equal [ 3, 9 ], @recognizer.send(:horizontal_line_candidates, pixels, width, height).map { |line| line[:y] }
  end

  test "recognizes time signature pairs near the opening bar and rejects incomplete pairs" do
    assert_nil @recognizer.send(:detect_time_signature, [])
    system = { bars: [ 50, 200 ], texts: [] }
    assert_nil @recognizer.send(:detect_time_signature, [ system ])
    system[:texts] = [ { text: "2", x: 60, y: 100 }, { text: "4", x: 60, y: 80 }, { text: "G", x: 60, y: 90 }, { text: "8", x: 200, y: 90 } ]
    assert_equal({ numerator: 2, denominator: 4 }, @recognizer.send(:detect_time_signature, [ system ]))
    system[:texts].shift
    assert_nil @recognizer.send(:detect_time_signature, [ system ])
  end

  test "recovers bar boundaries and frets from a complete synthetic five-line raster system" do
    width = 550
    height = 400
    pixels = "\xff".b * (width * height)
    lines = [ 100, 124, 148, 172, 196 ]
    lines.each { |y| (10..510).each { |x| pixels.setbyte(y * width + x, 0) } }
    [ 10, 260, 510 ].each { |x| (100..196).each { |y| pixels.setbyte(y * width + x, 0) } }
    [ [ 110, 90 ], [ 350, 136 ] ].each do |left, top|
      22.times do |row|
        12.times do |column|
          border = row < 2 || row >= 20 || column < 2 || column >= 10
          pixels.setbyte((top + row) * width + left + column, border ? 0 : 255)
        end
      end
    end
    page = Struct.new(:height).new(height)
    output = "header\n" + ocr_row("2") + ocr_row("4", x: 230)
    Dir.mktmpdir do |directory|
      Tef2::PdfCommand.stub(:capture3, ->(*args) { [ args[1].include?("glyph-atlas") ? output : "header\n", "", Status.new(true) ] }) do
        system = @recognizer.send(:build_system, pixels, width, height, page, 0,
          lines.map { |y| { y: y, x0: 10, x1: 510 } }, 1.0, 1.0, [], directory)
        assert system
        assert_equal [ 10.0, 260.0, 510.0 ], system[:bars]
        assert_equal [ [ 0, 2 ], [ 2, 4 ] ], system[:events].flat_map { |event| event[:notes].map { |note| [ note[:string], note[:fret] ] } }
        assert system[:raster]
      end
    end
  end
end
