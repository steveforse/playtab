require "test_helper"
require "tef2/pdf_vector_recognizer"

class Tef2PdfVectorBoundariesTest < ActiveSupport::TestCase
  Receiver = Struct.new(:segments, :curve_boxes, :subpaths, :page_size, :rectangles) do
    def rectangles = self[:rectangles] || []
  end
  NO_MARKS = { stems: [], beams: [] }.freeze
  Status = Struct.new(:success?)
  Point = Struct.new(:x, :y)

  setup { @recognizer = Tef2::PdfVectorRecognizer.new }

  def rectangle(x, y, width, height)
    points = [ [ x, y ], [ x + width, y ], [ x + width, y + height ], [ x, y + height ], [ x, y ] ]
    { start: points.first, raw: points, segments: points.drop(1).map { |px, py| { kind: :line, x: px, y: py } } }
  end

  def profile(count, width, height)
    [ Array.new(count) { |index| [ index.even? ? 0.0 : width, index % 3 == 0 ? height : 0.0 ] } ]
  end

  def ocr_row(text, line: 1, x: 0, y: 0)
    [ 5, 1, 1, 1, line, 1, x, y, 10, 12, 95, text ].join("\t") + "\n"
  end

  test "rejects absent and oversized uploads and pages without a supported system" do
    [ nil, "", "x" * (Tef2::PdfVectorRecognizer::MAX_PDF_SIZE + 1) ].each do |data|
      assert_raises(Tef2::PdfVectorRecognizer::Error) { @recognizer.recognize(data) }
    end
    page = Object.new
    page.define_singleton_method(:walk) { |_| }
    reader = Struct.new(:pages, :page_count).new([ page ], 1)
    @recognizer.stub(:read_pdf, reader) do
      error = assert_raises(Tef2::PdfVectorRecognizer::Error) { @recognizer.recognize("%PDF-1.7") }
      assert_match(/No five-line/, error.message)
    end
  end

  test "line recovery merges split staff segments while rejecting short tilted or outlying strokes" do
    receiver = Receiver.new([
      [ 0, 100, 150, 100 ], [ 150, 100.5, 300, 100.5 ],
      [ 0, 90, 300, 90 ], [ 0, 80, 300, 80 ], [ 0, 70, 300, 70 ], [ 0, 60, 300, 60 ],
      [ 0, 20, 300, 20 ], [ 0, 10, 20, 10 ], [ 0, 0, 300, 5 ],
      [ 100, 60, 100, 100 ], [ 104, 60, 104, 100 ], [ 200, 60, 200, 100 ],
      [ 250, 10, 250, 100 ], [ 280, 60, 280, 80 ]
    ], [], [], nil)
    system = @recognizer.send(:recover_staffs, receiver).first
    assert_equal 5, system[:lines].length
    assert_equal [ 0, 300 ], system.values_at(:x0, :x1)
    assert_equal [ [ 100.0, 104.0, 200.0 ], [ 104.0, 200.0 ] ], @recognizer.send(:barlines, receiver, system)
  end

  test "path capture tolerates missing paths and records curves in transformed coordinates" do
    receiver = Tef2::PdfVectorRecognizer::VectorPageReceiver.new
    state = Object.new
    state.define_singleton_method(:ctm_transform_point) { |x, y| Point.new(x + 10, y + 20) }
    state.define_singleton_method(:extension_option) { |value| value * 2 }
    receiver.stub(:state, state) do
      receiver.append_line(1, 2)
      receiver.append_curved_segment(0, 0, 2, 3, 4, 5)
      receiver.end_path
      receiver.begin_new_subpath(0, 0)
      receiver.end_path
      receiver.append_line(1, 1)
      receiver.append_line(2, 2)
      receiver.append_curved_segment(2, 3, 4, 5, 6, 7)
      receiver.end_path
      assert_equal [ [ 10, 20, 11, 21 ] ], receiver.segments
      assert_equal 1, receiver.subpaths.length
      assert_equal 2, receiver.curve_boxes.length
      assert_equal 8, receiver.extension_option(4)
      assert_nil receiver.unrecognized_operator
      assert receiver.respond_to?(:unrecognized_operator)
      receiver.send(:record_curve_box, nil, "bad")
      assert_equal 2, receiver.curve_boxes.length
    end
    receiver.stub(:state, nil) { assert_nil receiver.unrecognized_operator }
    points = @recognizer.send(:flatten_subpath, receiver.subpaths.first)
    assert_equal [ 16.0, 27.0 ], points.last
  end

  test "glyph clustering combines holes and translated shapes without treating overlapping digits as holes" do
    paths = [ rectangle(0, 0, 10, 12), rectangle(3, 3, 3, 5), rectangle(20, 0, 10, 12), rectangle(23, 3, 3, 5),
              rectangle(60, 0, 20, 12), rectangle(80, 0, 2, 2), rectangle(90, 0, 10, 12), rectangle(92, 0, 10, 12),
              { start: [ 0, 0 ], raw: [ [ 0, 0 ] ], segments: [] } ]
    receiver = Receiver.new([], [], paths, nil)
    shapes, instances = @recognizer.send(:cluster_glyphs, receiver, ->(x, _) { x < 85 })
    assert_equal 1, shapes.length
    assert_equal 2, shapes.first.length
    assert_equal [ 0, 0 ], instances.map { |instance| instance[:shape] }
    shapes, instances = @recognizer.send(:cluster_glyphs, receiver, ->(_, _) { true })
    assert_equal 4, instances.length
    assert_equal 1, shapes.length
  end

  test "close matching digit contours retain the larger shape but keep separate rows and unknown labels" do
    shapes = [ profile(5, 2, 4), profile(5, 3, 5) ]
    instances = [ { shape: 0, x: 10, y: 10 }, { shape: 1, x: 10.5, y: 10 }, { shape: 0, x: 30, y: 10 },
                  { shape: 0, x: 10, y: 20 }, { shape: 2, x: 10, y: 10 } ]
    merged = @recognizer.send(:merge_close_digit_instances, instances, [ 2, 2, nil ], shapes)
    assert_equal 4, merged.length
    assert merged.any? { |item| item[:shape] == 1 && item[:x] == 10.25 }
    assert merged.all? { |item| !item.key?(:label) }
    merged = @recognizer.send(:merge_close_digit_instances, [ { shape: 1, x: 10, y: 10 }, { shape: 0, x: 10.5, y: 10 } ], [ 2, 2 ], shapes)
    assert_equal 1, merged.first[:shape]
  end

  test "outline recognizers reject empty or incorrectly proportioned known profiles" do
    assert_nil @recognizer.send(:tabl_edit_outline_digit, [])
    assert_nil @recognizer.send(:tabl_edit_outline_right_hand_fingering, [])
    [ [ 145, 20, 10 ], [ 347, 2, 10 ], [ 296, 3, 10 ], [ 373, 3, 10 ], [ 373, 9, 10 ] ].each do |count, width, height|
      assert_nil @recognizer.send(:tabl_edit_outline_digit, profile(count, width, height))
    end
    [ [ 554, 6, 5 ], [ 554, 7, 8 ], [ 376, 2, 6 ], [ 376, 3, 8 ] ].each do |count, width, height|
      assert_nil @recognizer.send(:tabl_edit_outline_right_hand_fingering, profile(count, width, height))
    end
    assert_equal "F", @recognizer.send(:tabl_edit_outline_letter, profile(360, 6, 10))
    assert_equal "G", @recognizer.send(:tabl_edit_outline_letter, profile(400, 6, 10))
    assert_nil @recognizer.send(:tabl_edit_outline_letter, profile(20, 6, 10))
  end

  test "OCR caches recognized shapes and ignores failed or ambiguous readings" do
    glyph = [ [ [ 0, 0 ], [ 4, 0 ], [ 4, 8 ], [ 0, 8 ], [ 0, 0 ] ] ]
    @recognizer.stub(:tesseract_available?, false) { assert_nil @recognizer.send(:ocr_shape, glyph, "0123456789") }
    @recognizer.stub(:tesseract_available?, true) do
      calls = 0
      Tef2::PdfCommand.stub(:capture3, ->(*) { calls += 1; [ "5\n", "", Status.new(true) ] }) do
        2.times { assert_equal "5", @recognizer.send(:ocr_shape, glyph, "0123456789") }
      end
      assert_equal 1, calls
      Tef2::PdfCommand.stub(:capture3, [ "two letters", "", Status.new(true) ]) { assert_nil @recognizer.send(:ocr_shape, glyph, "AB") }
      Tef2::PdfCommand.stub(:capture3, [ "", "", Status.new(false) ]) { assert_nil @recognizer.send(:ocr_shape, glyph, "CD") }
    end
  end

  test "ambiguous geometric digits use numeric OCR results and otherwise retain the guess" do
    @recognizer.stub(:digit_from_geometry, 3) do
      @recognizer.stub(:ocr_shape, "5") { assert_equal 5, @recognizer.send(:label_digit, []) }
      @recognizer.stub(:ocr_shape, nil) { assert_equal 3, @recognizer.send(:label_digit, []) }
      @recognizer.stub(:ocr_shape, "7") { assert_equal 7, @recognizer.send(:label_digit, []) }
    end
  end

  test "a thin tall glyph read as a parenthesis is not a digit" do
    thin = [ [ [ 0.0, 0.0 ], [ 2.0, 0.0 ], [ 2.0, 10.0 ], [ 0.0, 10.0 ] ] ]
    @recognizer.stub(:digit_from_geometry, 1) do
      @recognizer.stub(:ocr_shape, "(") do
        assert_equal "(", @recognizer.send(:paren_side, thin)
        assert_nil @recognizer.send(:label_digit, thin)
      end
      @recognizer.stub(:ocr_shape, "1") do
        assert_nil @recognizer.send(:paren_side, thin)
        assert_equal 1, @recognizer.send(:label_digit, thin)
      end
    end
  end

  test "command availability is cached including a missing command" do
    calls = []
    @recognizer.stub(:system, ->(command, *) { calls << command; false }) do
      2.times { assert_not @recognizer.send(:tesseract_available?) }
      2.times { assert_not @recognizer.send(:pdftoppm_available?) }
    end
    assert_equal 2, calls.length
  end

  test "header OCR rejects malformed rows and sorts words into page order" do
    tsv = "header\nshort\n" + ocr_row("", line: 3) + ocr_row("second", x: 20) + ocr_row("first", x: 0) + ocr_row("later", line: 2, y: 50)
    assert_equal [ "second", "first", "later" ], @recognizer.send(:ocr_words, tsv).map { |word| word[:text] }
    words = [
      { x: 0.5, y: 0.2, w: 0.1, h: 0.02, conf: 90, text: "second" },
      { x: 0.1, y: 0.2, w: 0.1, h: 0.02, conf: 90, text: "first" },
      { x: 0.1, y: 0.5, w: 0.1, h: 0.02, conf: 90, text: "later" }
    ]
    assert_equal [ { top: 0.2, text: "first second" }, { top: 0.5, text: "later" } ],
      @recognizer.send(:header_lines, words)
    assert_empty @recognizer.send(:metadata_from_header_lines, [])
    assert_equal({ title: "Song" }, @recognizer.send(:metadata_from_header_lines, [ { text: " " }, { text: "Song" } ]))
  end

  test "header cropping uses validated page dimensions and converter results" do
    system = { top: 100 }
    receiver = Receiver.new([], [], [], [ 0, 0, 200, 300 ])
    assert_empty @recognizer.send(:header_metadata, nil, receiver, system)
    @recognizer.stub(:pdftoppm_available?, true) do
      @recognizer.stub(:tesseract_available?, true) do
        [ [], [ 0, 0, 0, 300 ], [ 0, 0, 200, 0 ] ].each do |box|
          assert_empty @recognizer.send(:header_metadata, "pdf", Receiver.new([], [], [], box), system)
        end
        assert_empty @recognizer.send(:header_metadata, "pdf", receiver, { top: 400 })
        Tef2::PdfCommand.stub(:capture2e, [ "", Status.new(false) ]) do
          assert_empty @recognizer.send(:header_metadata, "pdf", receiver, system)
        end
        Tef2::PdfCommand.stub(:capture2e, ->(*args) {
          if args.first == "pdftoppm"
            File.binwrite("#{args.last}.png", "png")
            [ "", Status.new(true) ]
          else
            [ "header\n" + ocr_row("Song") + ocr_row("Arranged by Someone", line: 2, y: 20) + ocr_row("example.com", line: 3, y: 40), Status.new(true) ]
          end
        }) do
          assert_equal({ title: "Song", arranger: "Arranged by Someone", subtitle: "example.com" }, @recognizer.send(:header_metadata, "pdf", receiver, system))
        end
        Tef2::PdfCommand.stub(:capture2e, ->(*) { raise "converter crashed" }) do
          assert_empty @recognizer.send(:header_metadata, "pdf", receiver, system)
        end
        Tef2::PdfCommand.stub(:capture2e, ->(*args) {
          if args.first == "pdftoppm"
            File.binwrite("#{args.last}.png", "png")
            [ "", Status.new(true) ]
          else
            [ "", Status.new(false) ]
          end
        }) do
          assert_empty @recognizer.send(:header_metadata, "pdf", receiver, system)
        end
      end
    end
  end

  test "filled digit classification distinguishes holes and open stroke profiles" do
    blank = ->(width = 18) { Array.new(30) { Array.new(width, 0) } }
    examples = [ [ blank.call(6), 1 ], [ blank.call(40), nil ], [ blank.call, 5 ] ]
    bottom = blank.call
    bottom.last(3).each { |row| row.fill(1) }
    examples << [ bottom, 2 ]
    open_zero = blank.call
    (12..18).each { |y| (0...4).each { |x| open_zero[y][x] = 1 } }
    examples << [ open_zero, 0 ]
    four = blank.call
    four.first(3).each { |row| (12...18).each { |x| row[x] = 1 } }
    examples << [ four, 4 ]
    seven = four.map(&:dup)
    (10..20).each { |y| (12...18).each { |x| seven[y][x] = 1 } }
    examples << [ seven, 7 ]
    five = blank.call
    (10..20).each { |y| [ *0...6, 16, 17 ].each { |x| five[y][x] = 1 } }
    examples << [ five, 5 ]
    three = blank.call
    (10..20).each { |y| (12...18).each { |x| three[y][x] = 1 } }
    examples << [ three, 3 ]
    examples.each do |grid, expected|
      @recognizer.stub(:rasterize, grid) do
        @recognizer.stub(:holes, []) do
          actual = @recognizer.send(:digit_from_geometry, [])
          expected.nil? ? assert_nil(actual) : assert_equal(expected, actual)
        end
      end
    end
    [ [ { area: 100, y: 0 }, 9 ], [ { area: 1, y: 29 }, 4 ], [ { area: 100, y: 29 }, 6 ],
      [ { area: 1, y: 15 }, 4 ], [ { area: 100, y: 15 }, 0 ] ].each do |hole, expected|
      @recognizer.stub(:rasterize, blank.call) do
        @recognizer.stub(:holes, [ hole ]) { assert_equal expected, @recognizer.send(:digit_from_geometry, []) }
      end
    end
    assert_empty @recognizer.send(:holes, Array.new(5) { Array.new(5, 1) })
    assert @recognizer.send(:rasterize, [ [ 0, 0 ], [ 4, 0 ], [ 4, 4 ], [ 0, 4 ] ], scale: 2).flatten.any?(&:positive?)
    assert_equal 1, @recognizer.send(:polygon_edges, [ [ 0, 0 ], [ 1, 1 ] ]).length
    assert_equal 0, @recognizer.send(:digit_from_geometry, profile(145, 6, 10))
  end

  test "assembles bounded notes and repeat edges from a synthetic vector page" do
    segments = [ 100, 90, 80, 70, 60 ].map { |y| [ 10, y, 200, y ] } +
      [ 10, 18, 191, 200 ].map { |x| [ x, 60, x, 100 ] }
    receiver = Receiver.new(segments, [], [], nil)
    system = @recognizer.send(:recover_staffs, receiver).first
    shapes = [ profile(347, 5, 10), profile(20, 2, 2) ]
    instances = [
      { shape: 0, x: 20, y: 97.1 }, { shape: 0, x: 80, y: 97.1 }, { shape: 0, x: 120, y: 97.1 },
      { shape: 0, x: 130, y: 82.1 }, { shape: 1, x: 140, y: 97.1 }, { shape: 0, x: 205, y: 97.1 }
    ]
    # Each digit has a stem below it; a stemless glyph of tab size is a rest.
    stems = [ 20, 80, 120, 130, 140, 205 ].map { |x| { x: x.to_f, base: 60.0 } }
    @recognizer.stub(:rhythm_marks, { stems: stems, beams: [], triplets: [] }) do
    @recognizer.stub(:cluster_glyphs, ->(_, band) { [ shapes, instances.select { |instance| band.call(instance[:x], instance[:y]) } ] }) do
      @recognizer.stub(:label_digit, ->(shape) { shape.equal?(shapes.first) ? 2 : nil }) do
        score = @recognizer.send(:build_score, [ receiver ], [ system ], "Song.pdf")
        assert_equal "Song", score[:title]
        assert_equal 1, score[:measures]
        assert_equal [ 2, 2 ], score[:notes].map { |note| note[:fret] }
        assert_equal [ "start", "end" ], score[:repeats].map { |repeat| repeat[:direction] }
        shapes.concat([ profile(305, 6, 10), profile(354, 5, 8), profile(554, 7, 5) ])
        instances.concat([ { shape: 0, x: 100, y: 120 }, { shape: 2, x: 85, y: 130 },
          { shape: 3, x: 82, y: 114 }, { shape: 4, x: 80, y: 30 } ])
        instances.concat([ 100, 90, 80, 70, 60 ].map { |y| { shape: 2, x: 0, y: y } })
        # The capo fret is read from the notes' zone only under a printed "Capo" label.
        score = @recognizer.stub(:header_metadata, { capo_marked: true }) do
          @recognizer.send(:build_score, [ receiver ], [ system ], "Song.pdf")
        end
        assert_equal 2, score[:capo]
        assert_equal "cCCCC", score[:tuning_label]
        assert_equal [ "C" ], score[:chords].map { |item| item[:name] }
        assert_equal [ "m" ], score[:fingerings].map { |item| item[:value] }
        assert score[:warnings].none? { |warning| warning.include?("not recognized") || warning.include?("confidently recognized") }
      end
    end
    end
    error = assert_raises(Tef2::PdfVectorRecognizer::Error) { @recognizer.send(:build_score, [], [ system ], "Song.pdf") }
    assert_equal "Internal vector recognition error.", error.message
    receiver.segments = segments.first(5)
    assert_raises(Tef2::PdfVectorRecognizer::Error) { @recognizer.send(:build_score, [ receiver ], [ system ], "Song.pdf") }
  end

  test "notes group into offset chords and rhythm handles dense or single-event measures" do
    [ 1, 2, 8, 17 ].each do |count|
      notes = count.times.map { |index| { x: index * 20, string: 0 } }
      @recognizer.send(:assign_rhythm, notes, nil, nil, NO_MARKS)
      assert_equal 0, notes.first[:position]
      assert_equal notes.map { |note| note[:position] }.sort, notes.map { |note| note[:position] }
    end
    notes = [ { x: 10, string: 0 }, { x: 10, string: 1 }, { x: 50, string: 0 }, { x: 55, string: 1 } ]
    assert_equal [ 2, 2 ], @recognizer.send(:note_events, notes).map { |event| event[:notes].length }
    upper = { x: 10, notes: [ { string: 0 } ] }
    assert_not @recognizer.send(:offset_chord_event?, upper, { x: 10, notes: [ { string: 1 } ] })
    assert_not @recognizer.send(:offset_chord_event?, upper, { x: 40, notes: [ { string: 1 } ] })
    assert_not @recognizer.send(:offset_chord_event?, upper, { x: 15, notes: [ { string: 0 } ] })
  end

  test "unknown chord labels and missing measure mappings are ignored" do
    system = { top: 100, bottom: 60, lines: [ 100, 90, 80, 70, 60 ], x0: 10, x1: 200 }
    shapes = [ profile(20, 4, 6) ]
    instances = [ { shape: 0, x: 80, y: 130 } ]
    @recognizer.stub(:cluster_glyphs, [ shapes, instances ]) do
      [ nil, "", "Z", "C" ].each do |label|
        @recognizer.stub(:ocr_shape, label) do
          chords = []
          @recognizer.send(:chords_for_system, Receiver.new([], [], [], nil), system, ->(_) { nil }, chords)
          assert_empty chords
        end
      end
    end
  end

  test "fingering and technique labels require nearby notes within a mapped measure" do
    system = { top: 100, bottom: 60, lines: [ 100, 90, 80, 70, 60 ], x0: 10, x1: 200 }
    receiver = Receiver.new([], [], [], nil)
    shapes = [ profile(554, 7, 5) ]
    instances = [ { shape: 0, x: 80, y: 30 } ]
    @recognizer.stub(:cluster_glyphs, [ shapes, instances ]) do
      [ [ nil, [] ], [ 0, [] ], [ 0, [ { measure: 0, x: 100, string: 0 } ] ] ].each do |measure, notes|
        fingerings = []
        @recognizer.send(:fingerings_for_system, receiver, system, ->(_) { measure }, notes, fingerings)
        assert_empty fingerings
      end
    end
    @recognizer.stub(:cluster_glyphs, [ [ profile(20, 4, 6) ], instances ]) do
      fingerings = []
      @recognizer.send(:fingerings_for_system, receiver, system, ->(_) { 0 }, [], fingerings)
      assert_empty fingerings
    end
    shapes = [ profile(354, 5, 8) ]
    instances = [ { shape: 0, x: 80, y: 114 } ]
    @recognizer.stub(:cluster_glyphs, [ shapes, instances ]) do
      [ [ nil, [] ], [ 0, [] ], [ 0, [ { measure: 0, x: 110, string: 1 } ] ] ].each do |measure, notes|
        techniques = []
        @recognizer.send(:techniques_for_system, receiver, system, ->(_) { measure }, notes, techniques)
        assert_empty techniques
      end
      techniques = []
      notes = [ { measure: 0, x: 110, string: 0, position: 0 }, { measure: 0, x: 81, string: 1, position: 64 } ]
      @recognizer.send(:techniques_for_system, receiver, system, ->(_) { 0 }, notes, techniques)
      assert_equal [ 1 ], techniques.map { |item| item[:string] }
    end
    @recognizer.stub(:cluster_glyphs, [ [ profile(20, 4, 6) ], instances ]) do
      @recognizer.stub(:ocr_shape, nil) do
        techniques = []
        @recognizer.send(:techniques_for_system, receiver, system, ->(_) { 0 }, [], techniques)
        assert_empty techniques
      end
    end
  end

  test "all three-by-three ink masks identify exactly the enclosed center pixel" do
    512.times do |mask|
      grid = Array.new(3) { |y| Array.new(3) { |x| (mask >> (y * 3 + x)) & 1 } }
      enclosed = grid[1][1].zero? && [ 1, 3, 5, 7 ].all? { |bit| ((mask >> bit) & 1) == 1 }
      assert_equal(enclosed ? [ { area: 1, y: 1 } ] : [], @recognizer.send(:holes, grid), "ink mask #{mask}")
    end
    assert_equal [ [ 1, 1 ], [ 1, 0 ] ], @recognizer.send(:glyph_png, [ [ [ 0, 0 ], [ 0, 0 ] ] ], scale: 1, pad: 0)
  end

  test "the public recognizer passes recovered page dimensions and systems into score assembly" do
    page = Object.new
    page.define_singleton_method(:attributes) { { MediaBox: [ 0, 0, 200, 300 ] } }
    page.define_singleton_method(:walk) do |receiver|
      receiver.instance_variable_set(:@segments, [ 100, 90, 80, 70, 60 ].map { |y| [ 10, y, 200, y ] })
    end
    reader = Struct.new(:pages, :page_count).new([ page ], 1)
    @recognizer.stub(:read_pdf, reader) do
      @recognizer.stub(:build_score, ->(receivers, systems, filename, *) {
        assert_equal [ 0, 0, 200, 300 ], receivers.first.page_size
        assert_equal 1, systems.length
        { title: filename }
      }) do
        Tef2::PdfVectorRecognizer.stub(:new, @recognizer) do
          assert_equal({ title: "Song.pdf" }, Tef2::PdfVectorRecognizer.recognize("%PDF-1.7", filename: "Song.pdf"))
        end
      end
    end
  end

  test "capo and tuning labels need positive digits and one nearby letter for each string" do
    system = { top: 100, bottom: 60, lines: [ 100, 90, 80, 70, 60 ], x0: 10, x1: 200 }
    receiver = Receiver.new([], [], [], nil)
    @recognizer.stub(:cluster_glyphs, [ [ profile(145, 6, 10) ], [ { shape: 0, x: 10, y: 120 }, { shape: 0, x: 80, y: 120 } ] ]) do
      assert_nil @recognizer.send(:capo_for_system, receiver, system, [ 10, 200 ])
    end
    @recognizer.stub(:cluster_glyphs, [ [ profile(20, 2, 2) ], [ { shape: 0, x: 80, y: 120 } ] ]) do
      @recognizer.stub(:digit_from_geometry, nil) { assert_nil @recognizer.send(:capo_for_system, receiver, system, [ 10, 200 ]) }
    end
    @recognizer.stub(:cluster_glyphs, [ [ profile(305, 6, 10) ], Array.new(5) { { shape: 0, x: 0, y: 0 } } ]) do
      assert_nil @recognizer.send(:tuning_label_for_system, receiver, system)
    end
    @recognizer.stub(:digit_from_geometry, 2) { assert_equal 2, @recognizer.send(:label_digit, []) }
  end

  test "strum and slide strokes reject noise and stay attached to local notes once" do
    system = { top: 100, bottom: 60, lines: [ 100, 90, 80, 70, 60 ], x0: 10, x1: 200 }
    triangle = { start: [ 78, 96 ], segments: [ { kind: :line, x: 80, y: 104 }, { kind: :line, x: 82, y: 96 }, { kind: :line, x: 78, y: 96 } ] }
    receiver = Receiver.new([], [], [ triangle, triangle, rectangle(70, 95, 2, 8), rectangle(70, 95, 4, 2), rectangle(70, 80, 4, 8), rectangle(70, 110, 4, 8) ], nil)
    receiver.subpaths << { start: [ 70, 95 ], segments: [ { kind: :line, x: 74, y: 95 }, { kind: :line, x: 74, y: 103 }, { kind: :line, x: 70, y: 103 } ] }
    [ [ nil, [] ], [ 0, [] ], [ 0, [ { measure: 0, x: 120, string: 0 } ] ] ].each do |measure, notes|
      marks = []
      @recognizer.send(:strums_for_system, receiver, system, ->(_) { measure }, notes, marks)
      assert_empty marks
    end
    marks = []
    @recognizer.send(:strums_for_system, receiver, system, ->(_) { 0 }, [ { measure: 0, x: 79, string: 0, position: 0 } ], marks)
    assert_equal 1, marks.length
    assert_equal "up", marks.first[:direction]
    stroke = ->(x, y, width, height) { { start: [ x, y ], segments: [ { kind: :line, x: x + width, y: y + height } ] } }
    valid = stroke.call(70, 90, 8, 7)
    receiver.subpaths = [ valid, valid, rectangle(70, 90, 8, 7), stroke.call(70, 90, 2, 7), stroke.call(70, 90, 8, 2),
      stroke.call(70, 90, 12, 4), stroke.call(70, 90, 6, 10), stroke.call(70, 70, 8, 7), stroke.call(70, 100, 8, 7),
      stroke.call(0, 90, 8, 7), stroke.call(200, 90, 8, 7) ]
    [ [ nil, [] ], [ 0, [] ], [ 0, [ { measure: 0, x: 120, string: 0 } ] ] ].each do |measure, notes|
      techniques = []
      @recognizer.send(:slide_ins_for_system, receiver, system, ->(_) { measure }, notes, techniques)
      assert_empty techniques
    end
    techniques = []
    @recognizer.send(:slide_ins_for_system, receiver, system, ->(_) { 0 }, [ { measure: 0, x: 80, string: 0, position: 0 } ], techniques)
    assert_equal 1, techniques.length
    assert_nil @recognizer.send(:arrowhead_direction, [ [ [ 0, 0 ], [ 4, 0 ], [ 4, 8 ], [ 0, 8 ] ] ])
    assert_nil @recognizer.send(:arrowhead_direction, [ [ [ 0, 0 ], [ 4, 0 ], [ 4, 2 ], [ 0, 2 ] ] ])
  end

  test "tie arcs below the bottom staff line connect distinct note onsets" do
    system = { top: 100, bottom: 60 }
    receiver = Receiver.new([], [ { x: 77.5, y: 50, width: 15, height: 4 } ], [], nil)
    notes = [ { x: 70, string: 4, measure: 0, position: 0 }, { x: 85, string: 4, measure: 0, position: 256 } ]
    ties = []
    @recognizer.send(:ties_for_system, receiver, system, notes, ties)
    assert_equal [ "start", "stop" ], ties.map { |tie| tie[:type] }
  end
end
