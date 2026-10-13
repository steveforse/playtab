require "test_helper"
require "tef2/pdf_recognizer"

class Tef2PdfRhythmBoundariesTest < ActiveSupport::TestCase
  setup { @recognizer = Tef2::PdfRecognizer.new }

  def events(xs, **changes)
    xs.map { |x| { x: x, notes: [ { string: 0, fret: 2, y: 100 } ] }.merge(changes) }
  end

  def call(method, *args, **options)
    @recognizer.send(method, *args, **options)
  end

  test "ambiguous and oversized beam assignments defer to another rhythm source" do
    assert_nil call(:exact_beam_durations, 0, 100, events([ 0, 10, 20 ], beam_count: 2), 256, 1024)
    assert_nil call(:exact_beam_durations, 0, 100, events((0..6).map { |i| i * 10 }, beam_count: 0), 256, 1024)
    assert_equal [ 64 ], call(:exact_beam_durations, 0, 100, events([ 40 ], beam_count: 2), 256, 1024)
    assert_equal 0.0, call(:gap_pattern_error, [], [])
    assert_equal 0.0, call(:gap_pattern_error, [ 128 ], events([ 0, 10 ]))
  end

  test "spacing rejects late starts overlapping onsets and a pattern that overfills the bar" do
    assert_nil call(:spacing_rhythm_positions, 0, 100, [ 20, 40 ], 1024, 128)
    assert_nil call(:spacing_rhythm_positions, 0, 100, [ 0, 0, 10 ], 1024, 128)
    assert_nil call(:spacing_rhythm_positions, 0, 100, [ 0, 10, 30 ], 256, 128)
    assert_nil call(:spacing_rhythm_positions, 0, 100, [ 0.0, 10.0, 20.0, 55.0 ], 1024, 128)
  end

  test "triplet groups must be complete disjoint and rhythmically unambiguous" do
    notes = events([ 0, 10, 20, 30 ])
    assert_nil call(:triplet_rhythm_positions, notes, 1024, [ -1 ])
    assert_nil call(:triplet_rhythm_positions, notes, 1024, [ 2 ])
    assert_nil call(:triplet_rhythm_positions, notes, 1024, [ 0, 1 ])
    assert_nil call(:triplet_rhythm_positions, notes, 1024, [ 0 ])
    assert_equal [ 0, 85, 171, 256 ], call(:triplet_rhythm_positions, notes, 512, [ 0 ])
    assert_empty call(:triplet_rest_positions, notes, [ 0, 128, 256, 384 ], 1024, [ 0, 3 ])
    assert_equal [ 853, 939 ], call(:triplet_rest_positions, notes, [ 0, 256, 512, 768 ], 1024, [ 3 ])
  end

  test "dotted solvers reject impossible or ambiguous duration assignments" do
    assert_nil call(:dotted_rhythm_positions, 0, 100, events([ 0, 10 ]), 64, 32, [ 0 ])
    assert_nil call(:dotted_rhythm_positions, 0, 100, events([ 0, 10, 20 ]), 1024, 32, [ 0, 1, 2 ])
    assert_nil call(:dotted_rhythm_positions, 0, 100, events([ 0, 0, 0, 0 ]), 1024, 32, [ 0 ])
    assert_equal [ 0, 96, 192, 256, 288, 320 ], call(:beamed_dotted_rhythm_positions, events((0..5).to_a), 352, 32, [ 0, 1 ])
    assert_nil call(:beamed_dotted_rhythm_positions, events((0..5).to_a), 256, 32, [ 0, 1, 2 ])
    assert_nil call(:beamed_dotted_rhythm_positions, events((0..5).to_a), 256, 32, [ 0, 3 ])
    assert_nil call(:rhythm_positions_from_durations, [ 0, 4 ], 4)
    assert_nil call(:rhythm_positions_from_durations, [ 1, 2 ], 4)
    assert call(:fine_dotted_grid?, [ 0, 3, 6 ], events((0..6).to_a))
    refute call(:fine_dotted_grid?, [ 0, 2, 4 ], events((0..6).to_a))
  end

  test "silent stems need distinct sounding onsets to determine their spacing" do
    system = { silent_stems: [ 15 ] }
    assert_empty call(:silent_positions, system, 0, 100, events([ 10, 20 ], notes: []), [ 0, 128 ], 128, 1024)
    assert_empty call(:silent_positions, system, 0, 100, events([ 10 ]), [ 0 ], 128, 1024)
    assert_empty call(:silent_positions, system, 0, 100, events([ 10, 11 ]), [ 0, 128 ], 128, 1024)
  end

  test "beam evidence ignores short distant vertical and outside-staff segments" do
    segments = [ [ 0, 90, 2, 90 ], [ 30, 90, 40, 90 ], [ 0, 90, 10, 92 ], [ 0, 40, 10, 40 ] ]
    assert_nil call(:beam_count_for_event, 5, segments, 100)
    assert_equal 2, call(:beam_count_for_event, 5, [ [ 0, 90, 10, 90 ], [ 0, 85, 10, 85 ] ], 100)
  end

  test "duration dots require a note or an explicit recognition flag" do
    notes = events([ 10, 20 ], notes: [])
    notes[0][:dotted] = true
    assert_equal [ 0 ], call(:dotted_event_indices, { curve_boxes: [], top: 100 }, notes, 0, 100)
    assert_empty call(:curve_dot_centers, [ { x: 10, y: 90, width: 1, height: 1 } ])
  end
end
