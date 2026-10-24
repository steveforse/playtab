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

  test "a page number's 3 is never a triplet label, even under a beam" do
    item = { x: 26, y: 80, text: "3" }
    beam = [ [ 5, 76, 40, 76 ] ]
    page = %w[P a g e 1 /].each_with_index.map { |char, index| { x: index * 4, y: 80, text: char } }
    assert call(:triplet_marker_label?, system(segments: beam), item, [], 0, 100)
    refute call(:triplet_marker_label?, system(segments: beam, texts: page + [ item ]), item, [], 0, 100)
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
    # The triplet's beam lies under the "3" (x 35) and spans its group.
    score_system = system(events: [ 10, 35, 60 ].map { |x| { x: x, notes: [ { x: x, y: 120, string: 0, fret: 2 } ] } },
                          segments: [ [ 25, 84, 45, 84 ] ])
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

  test "repeats ignore unknown boundaries and a backward repeat before the first measure" do
    repeats = [ { boundary: 300, direction: "forward" }, { boundary: 0, direction: "backward" } ]
    assert_empty call(:repeat_metadata, [ system(repeat_barlines: repeats) ])
    assert_equal [ { measure: 1, location: "right", direction: "backward", confidence: "high" } ],
                 call(:repeat_metadata, [ system(measure_start: 2, repeat_barlines: [ repeats.last ]) ])
    assert_empty call(:raster_repeat_start_metadata, [ system(raster_endings: [ { first_measure: 0, last_measure: 0 } ]) ])
    score_system = system(raster_endings: [ { first_measure: 0, last_measure: 0 } ],
                          repeat_barlines: [ { boundary: 0, direction: "forward" }, { boundary: 100, direction: "backward" } ])
    assert_equal [ { measure: 0, location: "left", direction: "forward", confidence: "high" } ],
                 call(:raster_repeat_start_metadata, [ score_system ])
  end

  test "ending labels reject incomplete systems distant rows and the middle of a measure" do
    labels = [ { text: "1.", x: 0, y: 145 }, { text: "2.D", x: 100, y: 150 },
               { text: "1.", x: 0, y: 140 }, { text: "2.", x: 0, y: 190 },
               { text: "1.", x: 50, y: 150 }, { text: "noise", x: 0, y: 150 } ]
    assert_empty call(:endings_for_system, system(bars: [ 0 ]), labels)
    assert_equal [ "1", "2" ], call(:endings_for_system, system, labels).map { |ending| ending[:number] }
  end

  test "metadata deduplication compares complete values and preserves distinct positions" do
    first = { measure: 0, position: 0, text: "A" }
    second = first.merge(position: 128)
    assert_equal [ first, second ], call(:deduplicate_metadata, [ second, first, first.to_a.reverse.to_h ])
  end

  test "tempo recognition accepts metronome text and requires a nearby numeric glyph" do
    assert_equal 112, call(:tempo, [ { texts: [ { text: "M.M. = 112" } ] } ])
    symbols = [ { text: "quarter", x: 10, y: 100 }, { text: "96", x: 20, y: 100 } ]
    assert_equal 96, call(:tempo, [ { texts: symbols } ])
    assert_nil call(:tempo, [ { texts: [ symbols.first, symbols.last.merge(y: 150) ] } ])
    assert_equal 128, call(:position_step, 0, 100, [ 10, 11 ])
    assert_equal "", call(:staff_tuning_label, system(bars: []))
    assert_equal [ 1, 5 ], call(:unique_sorted, [ 5, 2, 1 ])
  end

  test "technique labels require a valid location and a nearby note" do
    assert_empty call(:techniques_for_system, system, [ { text: "h", x: 10, y: 160 } ])
    assert_empty call(:techniques_for_system, system(events: []), [ { text: "T", x: 10, y: 80 } ])
    notes = [ { x: 10, y: 120, string: 0, fret: 2 }, { x: 40, y: 120, string: 0, fret: 1 } ]
    score_system = system(events: notes.map { |note| { x: note[:x], notes: [ note ] } })
    assert_equal notes.first, call(:technique_note, score_system, { x: 10 }, "hammer-on")
    assert_equal notes.last, call(:technique_note, score_system, { x: 60 }, "pull-off")
    labels = [ { text: "P", x: 10, y: 80 }, { text: "O", x: 5, y: 81 } ]
    assert_equal labels, call(:combined_marker_texts, labels)
    assert_nil call(:lyrics, [ { texts: Array.new(4) { |i| { x: 10, y: 100 + i * 10, text: " " } }, systems: [] } ])
  end

  test "section and technique labels outside the system bounds are ignored" do
    assert_empty call(:sections_for_system, system, [ { text: "Verse", x: 200, y: 150 } ])
    assert_empty call(:techniques_for_system, system, [ { text: "T", x: 200, y: 80 } ])
    labels = [ { text: "P", x: 10, y: 80 }, { text: "O", x: 10, y: 80 } ]
    assert_equal labels, call(:combined_marker_texts, labels)
    assert_nil call(:lyrics, [ { texts: Array.new(4) { |i| { x: 10, y: 100 + i * 10, text: " " } }, systems: [] } ])
    assert_equal [ { measure: 2, location: "left", number: "3", type: "start", confidence: "high" } ],
                 call(:raster_endings_for_system, system(measure_start: 1, raster_endings: [ { first_measure: 1, number: 3 } ]))
  end

  test "adjacent ordinary labels are not combined into a technique" do
    labels = [ { text: "G", x: 10, y: 80 }, { text: "Maj", x: 15, y: 80 } ]
    assert_equal labels, call(:combined_marker_texts, labels)
  end
end
