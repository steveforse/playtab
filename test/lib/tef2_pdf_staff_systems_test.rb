require "test_helper"
require "tef2/pdf_recognizer"

class Tef2PdfStaffSystemsTest < ActiveSupport::TestCase
  # Five staff lines from y0 at the given spacing, from x 50 to 400.
  def staff_lines(y0, spacing)
    5.times.map { |index| [ y0 + index * spacing, 50.0, 400.0 ] }
  end

  # A vertical barline from the bottom line up to a top that stops short of the top line.
  def barline(x, y0, spacing, short)
    [ x, y0, x, y0 + 4 * spacing - short ]
  end

  def systems(lines, barline_rects: [], segments: [])
    Tef2::PdfRecognizer.new.send(:staff_systems, [], segments, [], lines, 40, [], barline_rects, [])
  end

  test "a filled barline that stops short of the outer lines still makes a system at 12 pt spacing" do
    lines = staff_lines(100, 12)
    rects = [ barline(120, 100, 12, 1.5), barline(260, 100, 12, 1.5), barline(400, 100, 12, 1.5) ]

    found = systems(lines, barline_rects: rects)

    assert_equal 1, found.length
    assert_equal [ 120, 260, 400 ], found.first[:bars].map(&:round)
  end

  test "the allowed shortfall of a filled barline scales with the line spacing" do
    # 3 pt short: within 15% of a 24 pt spacing, past it at 12 pt.
    assert_equal 1, systems(staff_lines(100, 24), barline_rects: [ barline(120, 100, 24, 3), barline(300, 100, 24, 3) ]).length
    assert_empty systems(staff_lines(100, 12), barline_rects: [ barline(120, 100, 12, 3), barline(300, 100, 12, 3) ])
  end

  test "a stroked barline keeps the one point tolerance" do
    strokes = [ [ 120.0, 100.0, 120.0, 146.5 ], [ 260.0, 100.0, 260.0, 146.5 ] ]

    assert_empty systems(staff_lines(100, 12), segments: strokes)
  end

  test "a fallback reading with too few notes is refused with the text route's error" do
    recognizer = Tef2::PdfRecognizer.new
    recognizer.stub(:recognize_without_text_systems, { notes: [ {}, {} ] }) do
      error = assert_raises(Tef2::PdfRecognizer::Error) do
        recognizer.send(:checked_fallback, "pdf", "file.pdf", [], [ :system ])
      end
      assert_equal "No tablature notes were recognized.", error.message
    end
  end

  test "a fallback reading with enough notes for its staves is accepted" do
    recognizer = Tef2::PdfRecognizer.new
    notes = Array.new(Tef2::PdfRecognizer::MIN_NOTES_PER_FALLBACK_SYSTEM * 2) { {} }
    recognizer.stub(:recognize_without_text_systems, { notes: notes }) do
      assert_equal notes, recognizer.send(:checked_fallback, "pdf", "file.pdf", [], [ :a, :b ])[:notes]
    end
  end
end
