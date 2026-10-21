require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterTextTest < ActiveSupport::TestCase
  Page = Struct.new(:height)
  Status = Struct.new(:success?)

  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def row(text, x: 10, y: 10, confidence: 95, line: 1)
    [ 5, 1, 1, 1, 1, line, x, y, 10, 12, confidence, text ].join("\t") + "\n"
  end

  test "page OCR groups words by visual row and OCR line while dropping malformed and weak words" do
    output = "header\nshort\n" + row("one", x: 30) + row("Verse") + row("again", y: 30, line: 2) + row("noise", confidence: 24) + row(" ")
    Tef2::PdfCommand.stub(:capture3, [ output, "", Status.new(true) ]) do
      texts = @recognizer.send(:page_texts, "page.png", Page.new(300), 2, 2)
      assert_equal [ "Verse one", "again" ], texts.select { |item| item[:visual] }.map { |item| item[:text] }
      assert_equal [ "Verse one", "again" ], texts.reject { |item| item[:visual] || item[:word] }.map { |item| item[:text] }
      verse = texts.find { |item| item[:word] && item[:text] == "Verse" }
      assert_equal [ 20, 256, 20, 95 ], verse.values_at(:x, :y, :width, :confidence)
      refute texts.any? { |item| item[:text].include?("noise") }
    end
    Tef2::PdfCommand.stub(:capture3, [ "", "unavailable", Status.new(false) ]) do
      assert_empty @recognizer.send(:page_texts, "page.png", Page.new(300), 1, 1)
    end
  end

  test "technique OCR keeps only confident H P and S labels and maps crop coordinates" do
    pixels = "\xff".b * 40_000
    output = "header\nshort\n" + row("H") + row("P", confidence: 20) + row("7")
    Dir.mktmpdir do |directory|
      Tef2::PdfCommand.stub(:capture3, [ output, "", Status.new(true) ]) do
        assert_equal [ { x: 15.0, y: 243.0, text: "H" } ], @recognizer.send(:raster_technique_texts, pixels, 200, 200, 0, 199, 100, Page.new(300), 1, 1, directory)
      end
      Tef2::PdfCommand.stub(:capture3, [ "", "failed", Status.new(false) ]) do
        assert_empty @recognizer.send(:raster_technique_texts, pixels, 200, 200, 0, 199, 100, Page.new(300), 1, 1, directory)
      end
      assert_empty @recognizer.send(:raster_technique_texts, pixels, 200, 200, 20, 10, 100, Page.new(300), 1, 1, directory)
    end
  end

  test "gray technique enhancement deduplicates repeated threshold readings and ignores multi-letter noise" do
    pixels = "\xff".b * 40_000
    20.times { |y| 20.times { |x| pixels.setbyte(y * 200 + x, 0) } }
    output = "header\nshort\n" + row("H") + row("HH") + row("7")
    Dir.mktmpdir do |directory|
      Tef2::PdfCommand.stub(:capture3, [ output, "", Status.new(true) ]) do
        items = @recognizer.send(:enhanced_raster_technique_texts, pixels, 200, 0, 0, 40, 40, Page.new(300), 1, 1, directory, ocr_threshold: Tef2::PdfRasterRecognizer::GRAY_OCR_PIXEL)
        assert_equal [ { x: 7.5, y: 289.0, text: "H" } ], items
      end
      Tef2::PdfCommand.stub(:capture3, [ "", "failed", Status.new(false) ]) do
        assert_empty @recognizer.send(:enhanced_raster_technique_texts, pixels, 200, 0, 0, 40, 40, Page.new(300), 1, 1, directory, ocr_threshold: Tef2::PdfRasterRecognizer::GRAY_OCR_PIXEL)
      end
    end
  end

  test "synthetic fingering ink recovers I T and M from separate components below the staff" do
    pixels = "\xff".b * 40_000
    [ [ 20, 5 ], [ 60, 14 ], [ 100, 30 ] ].each do |left, width|
      (95..114).each { |y| (left...(left + width)).each { |x| pixels.setbyte(y * 200 + x, 0) } }
    end
    items = @recognizer.send(:raster_fingering_texts, pixels, 200, 200, 0, 40, Page.new(300), 1, 1)
    assert_equal %w[I T M], items.map { |item| item[:text] }
    assert_equal [ 195.0 ], items.map { |item| item[:y] }.uniq
    assert_empty @recognizer.send(:raster_fingering_texts, pixels, 200, 200, 200, 40, Page.new(300), 1, 1)
    assert_empty @recognizer.send(:raster_fingering_texts, pixels, 200, 200, 0, 200, Page.new(300), 1, 1)
  end

  test "metadata fallback retains complete scan features and reports only those still missing" do
    note = { measure: 0, position: 0, string: 0, fret: 2, raster_slide: true }
    score = { notes: [ note, note.merge(position: 128, fret: 4, raster_slide: false) ], lyrics: "Verse", warnings: [ "PDF chord names are preserved without chord voicings or diagrams." ] }
    pages = [ { texts: [], raster_chord_diagrams: [ { name: "G" }, { name: "G" } ] } ]
    result = @recognizer.send(:apply_raster_metadata_fallbacks, score, pages)
    assert_equal [ "slide" ], result[:techniques].map { |item| item[:type] }
    assert_empty result[:warnings]
    assert_equal [ { name: "G" } ], result[:chord_diagrams]
    result = @recognizer.send(:apply_raster_metadata_fallbacks, result.merge(lyrics: nil), pages)
    assert_match(/lyrics are not imported yet/, result[:warnings].last)
    assert_not @recognizer.send(:technique_pair_exists?, { measure: 99, position: 0, string: 0 }, result[:notes])
  end

  test "metadata fallback preserves grace slides and valid recovered pull offs" do
    notes = [ { measure: 0, position: 0, string: 0, fret: 4, grace_note_fret: 2, grace_note_technique: "slide-in", raster_pull_off: true },
              { measure: 0, position: 128, string: 0, fret: 2, grace_note_fret: 4, grace_note_technique: "pull-off" } ]
    score = { notes: notes, lyrics: "Verse", warnings: [] }
    result = @recognizer.send(:apply_raster_metadata_fallbacks, score, [ { texts: [] } ])
    assert_equal [ "slide-in", "pull-off" ], result[:techniques].map { |item| item[:type] }
  end

  test "raster crop image failures return no technique text" do
    Vips::Image.stub(:new_from_memory, ->(*) { raise Vips::Error, "invalid image" }) do
      assert_empty @recognizer.send(:raster_technique_texts, "\xff".b * 40_000, 200, 200, 0, 199, 100, Page.new(300), 1, 1, "/tmp")
      assert_empty @recognizer.send(:enhanced_raster_technique_texts, "\xff".b * 40_000, 200, 0, 0, 40, 40, Page.new(300), 1, 1, "/tmp",
                                    ocr_threshold: Tef2::PdfRasterRecognizer::GRAY_OCR_PIXEL)
    end
    score = { notes: [], warnings: [ "The PDF tuning label was not recognized; review the imported tuning." ] }
    result = @recognizer.send(:apply_raster_metadata_fallbacks, score, [ { texts: [ { text: "(G tuning)" } ] } ])
    assert_equal "gDGBD", result[:tuning_label]
    assert_not result[:warnings].include?("The PDF tuning label was not recognized; review the imported tuning.")
  end
end
