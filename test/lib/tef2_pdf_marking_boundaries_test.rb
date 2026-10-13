require "test_helper"
require "tef2/pdf_recognizer"

class Tef2PdfMarkingBoundariesTest < ActiveSupport::TestCase
  setup { @recognizer = Tef2::PdfRecognizer.new }

  def call(method, *args, **options)
    @recognizer.send(method, *args, **options)
  end

  def system(**changes)
    { bars: [ 0, 100 ], top: 100, bottom: 140, measure_start: 0, texts: [],
      events: [ { x: 10, notes: [ { x: 10, y: 120, string: 0, fret: 2 } ] } ] }.merge(changes)
  end

  test "OCR substitutes become fingering letters only on the raster path" do
    %w[1 | l].each { |label| assert_equal "I", call(:normalize_fingering_label, label, raster: true) }
    assert_equal "T", call(:normalize_fingering_label, "Hi", raster: true)
    assert_equal "1", call(:normalize_fingering_label, "1")
    assert_nil call(:normalize_fingering_label, "Hi")
    assert_nil call(:normalize_raster_fingering_label, "2")
    assert_nil call(:normalize_raster_fingering_label, nil)
    assert_equal "I", call(:normalize_raster_fingering_label, "|")
  end

  test "page OCR overrides the same raster fingering while a stacked I under M is preserved" do
    i = { text: "I", x: 12, y: 80 }
    m = { text: "M", x: 10, y: 80 }
    extra = { text: "T", x: 40, y: 80 }
    score_system = system(raster: true, page_texts: [ m, { text: "noise", x: 20, y: 80 } ], raster_fingering_texts: [ i, extra ])
    assert_equal [ m, extra, i ], call(:fingering_texts_for_system, score_system, [])
    score_system[:raster_fingering_texts] = [ i.merge(y: 100) ]
    assert_equal [ m, i.merge(y: 100) ], call(:fingering_texts_for_system, score_system, [])
    score_system[:events] = []
    assert_equal [ m ], call(:fingering_texts_for_system, score_system.merge(raster_fingering_texts: [ i ]), [])
    assert_equal [ extra ], call(:fingering_texts_for_system, system(raster: true, page_texts: [], raster_fingering_texts: [ extra ]), [])
  end

  test "fingerings reject triplet numerals remote rows distant columns and missing notes" do
    score_system = system(events: [ 10, 35, 60 ].map { |x| { x: x, notes: [ { x: x, y: 120, string: 0, fret: 2 } ] } })
    labels = [ { text: "3", x: 35, y: 80 }, { text: "T", x: 10, y: 50 },
               { text: "T", x: 200, y: 80 }, { text: "T", x: 90, y: 80 }, { text: "I", x: 10, y: 80 } ]
    marks = call(:fingerings_for_system, score_system, labels)
    assert_equal [ "I" ], marks.map { |mark| mark[:value] }
    assert_nil call(:nearest_note, system(events: []), 10)
    assert_nil call(:nearest_note, score_system, 99, 10)
  end

  test "signature markers use inherited numerators and ignore distant measures or systems" do
    score_system = system
    markers = [ { x: 10, y: 120, numerator: nil, denominator: 8 },
                { x: 80, y: 120, numerator: 3, denominator: 4 },
                { x: 10, y: 200, numerator: 2, denominator: 4 } ]
    call(:assign_time_signature_markers, [ score_system ], markers, time_signature: { numerator: 6, denominator: 8 })
    assert_equal({ 0 => { numerator: 6, denominator: 8 } }, score_system[:time_signature_changes])
    call(:assign_time_signature_markers, [ score_system ], markers)
    assert_equal({ 0 => { numerator: nil, denominator: 8 } }, score_system[:time_signature_changes])
  end
end
