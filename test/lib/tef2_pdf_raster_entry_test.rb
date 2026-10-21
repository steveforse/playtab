require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterEntryTest < ActiveSupport::TestCase
  # Other tests in this process use libvips directly, and libvips' thread pool
  # does not survive a fork. These tests read pages in this process instead.
  setup do
    @previous_threads = ENV.fetch("PLAYTAB_PDF_THREADS", nil)
    ENV["PLAYTAB_PDF_THREADS"] = "1"
  end

  teardown do
    @previous_threads.nil? ? ENV.delete("PLAYTAB_PDF_THREADS") : ENV["PLAYTAB_PDF_THREADS"] = @previous_threads
  end

  Page = Struct.new(:width, :height)
  Reader = Struct.new(:pages) do
    def page_count
      pages.length
    end
  end
  Status = Struct.new(:success?)

  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def pixels(ink)
    width = 550
    data = "\xff".b * (width * 400)
    [ 100, 124, 148, 172, 196 ].each { |y| (10..510).each { |x| data.setbyte(y * width + x, ink) } }
    [ 10, 260, 510 ].each { |x| (100..196).each { |y| data.setbyte(y * width + x, 0) } }
    [ [ 110, 90 ], [ 350, 136 ] ].each do |left, top|
      22.times do |row|
        12.times do |column|
          border = row < 2 || row >= 20 || column < 2 || column >= 10
          data.setbyte((top + row) * width + left + column, border ? 0 : 255)
        end
      end
    end
    data
  end

  def render_result(data, reader = Reader.new([ Page.new(550, 400) ]))
    @recognizer.stub(:read_pdf, reader) do
      @recognizer.stub(:commands_available?, true) do
        @recognizer.stub(:system, false) do
          Tef2::PdfCommand.stub(:capture3, ->(*args) {
            if args.first == "pdftoppm"
              Vips::Image.new_from_memory(data, 550, 400, 1, :uchar).write_to_file("#{args.last}-1.png")
              [ "", "", Status.new(true) ]
            else
              rows = args[1].include?("glyph-atlas") ? [ [ 70, "2" ], [ 230, "4" ] ] : []
              output = "header\n" + rows.map { |x, text| [ 5, 1, 1, 1, 1, 1, x, 70, 10, 12, 95, text ].join("\t") + "\n" }.join
              [ output, "", Status.new(true) ]
            end
          }) { yield @recognizer.recognize("%PDF-1.7 synthetic", filename: "Synthetic scan.pdf") }
        end
      end
    end
  end

  test "the public raster pipeline reads black and gray synthetic scans without external OCR processes" do
    [ 0, 200 ].each do |ink|
      render_result(pixels(ink)) do |result|
        assert_equal 2, result[:measures]
        assert_equal [ [ 0, 2 ], [ 2, 4 ] ], result[:notes].map { |note| note.values_at(:string, :fret) }
        assert_equal "Synthetic scan", result[:title]
        assert_match(/Raster PDF/, result[:warnings].first)
      end
    end
  end

  test "blank rendered pages are rejected with a readable recognition error" do
    error = assert_raises(Tef2::PdfRasterRecognizer::Error) do
      render_result("\xff".b * (550 * 400)) { flunk "Blank scan must not return a score" }
    end
    assert_equal "No five-line tablature systems were found in the raster PDF.", error.message
  end

  test "a readable opening signature aligns the first note to the opening beat" do
    @recognizer.stub(:raster_signature_digit, 4) do
      render_result(pixels(0)) do |result|
        assert_equal({ numerator: 4, denominator: 4 }, result[:time_signature])
        assert_equal 0, result[:notes].first[:position]
      end
    end
  end

  test "raster recognition enforces page bounds before probing tools" do
    [ 0, 65 ].each do |count|
      @recognizer.stub(:read_pdf, Reader.new(Array.new(count))) do
        error = assert_raises(Tef2::PdfRasterRecognizer::Error) { @recognizer.recognize("%PDF-1.7 synthetic") }
        assert_equal "PDF page count is outside the supported range.", error.message
      end
    end
  end

  test "missing rendering tools report their dependency and unexpected failures keep their cause" do
    @recognizer.stub(:read_pdf, Reader.new([ Page.new(550, 400) ])) do
      @recognizer.stub(:commands_available?, false) do
        error = assert_raises(Tef2::PdfRasterRecognizer::Error) { @recognizer.recognize("%PDF-1.7 synthetic") }
        assert_equal "Raster PDF recognition requires pdftoppm and Tesseract.", error.message
      end
      @recognizer.stub(:commands_available?, true) do
        @recognizer.stub(:render_page, ->(*) { raise IOError, "renderer crashed" }) do
          error = assert_raises(Tef2::PdfRasterRecognizer::Error) { @recognizer.recognize("%PDF-1.7 synthetic") }
          assert_equal "Raster PDF recognition failed: renderer crashed", error.message
          assert_instance_of IOError, error.cause
        end
      end
    end
  end
end
