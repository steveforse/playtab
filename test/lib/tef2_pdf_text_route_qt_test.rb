# frozen_string_literal: true

require "test_helper"
require "tef2/pdf_recognizer"

class Tef2PdfTextRouteQtTest < ActiveSupport::TestCase
  Point = Struct.new(:x, :y)
  IdentityState = Struct.new(:matrix) do
    def ctm_transform_point(x, y = nil)
      x, y = x.x, x.y if y.nil?
      Point.new(x, y)
    end
  end

  def receiver
    Tef2::PdfRecognizer::PageReceiver.new.tap do |page_receiver|
      page_receiver.define_singleton_method(:state) { IdentityState.new }
    end
  end

  test "a filled narrow rectangle drawn with re is a barline; a stroked one is not" do
    page_receiver = receiver

    page_receiver.append_rectangle(100, 50, 1.5, 30)
    page_receiver.fill_path_with_nonzero
    page_receiver.append_rectangle(200, 50, 1.5, 30)
    page_receiver.stroke_path

    assert_equal [ [ 100.75, 50, 100.75, 80 ] ], page_receiver.barline_rects
    assert_empty page_receiver.segments
  end

  test "a filled hairline rectangle is a staff line; a beam-thick one is not" do
    page_receiver = receiver

    page_receiver.append_rectangle(28.2, 161.4, 538.4, 0.12)
    page_receiver.fill_path_with_nonzero
    page_receiver.append_rectangle(28.2, 170.0, 538.4, 1.3)
    page_receiver.fill_path_with_nonzero

    assert_equal [ [ 28.2, 161.46, 566.6, 161.46 ] ], page_receiver.staff_rules
    assert_empty page_receiver.segments
  end

  test "a staff line broken by a digit is joined across short pieces" do
    recognizer = Tef2::PdfRecognizer.new
    # Pieces of 7.8 and 9.9 pt sit between 4.8 pt gaps, as a digit leaves them.
    segments = [
      [ 10.0, 100.0, 60.0, 100.0 ],
      [ 64.8, 100.0, 72.6, 100.0 ],
      [ 77.4, 100.0, 87.3, 100.0 ],
      [ 92.1, 100.0, 150.0, 100.0 ]
    ]

    lines = recognizer.send(:pieced_staff_lines, segments, [])

    assert_equal [ [ 100.0, 10.0, 150.0 ] ], lines
  end

  test "SMuFL rest glyphs carry whole through thirty-second-note durations" do
    recognizer = Tef2::PdfRecognizer.new
    system = { top: 100, bottom: 127, texts: [
      { x: 30.0, y: 110.0, text: "" },
      { x: 40.0, y: 110.0, text: "" },
      { x: 50.0, y: 110.0, text: "" },
      { x: 60.0, y: 110.0, text: "" },
      { x: 70.0, y: 110.0, text: "" },
      { x: 80.0, y: 110.0, text: "" },
      { x: 40.0, y: 110.0, text: "7" }
    ] }

    rests = recognizer.send(:printed_rests, system, 20, 120)

    assert_equal [
      { x: 30.0, beam_count: -2 }, { x: 40.0, beam_count: -1 },
      { x: 50.0, beam_count: 0 }, { x: 60.0, beam_count: 1 },
      { x: 70.0, beam_count: 2 }, { x: 80.0, beam_count: 3 }
    ], rests
    assert_equal [ 1024, 512, 256, 128, 64, 32 ],
      rests.map { |rest| Tef2::BeamRhythm::QUARTER_TICKS / (2**rest[:beam_count]) }
  end

  test "a stacked pair of SMuFL digits is a printed time signature" do
    page_receiver = receiver
    page_receiver.instance_variable_set(:@smufl_time_symbols, [
      { x: 42.0, y: 676.6, digit: 3 },
      { x: 42.0, y: 668.1, digit: 8 },
      { x: 90.0, y: 668.1, digit: 4 }
    ])

    assert_equal [ { numerator: 3, denominator: 8, x: 42.0, y: 676.6 } ],
      page_receiver.smufl_time_signature_markers.map { |marker| marker.slice(:numerator, :denominator, :x, :y) }
  end
end
