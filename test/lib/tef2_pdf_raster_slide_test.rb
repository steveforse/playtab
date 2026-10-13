require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterSlideTest < ActiveSupport::TestCase
  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def note(**changes)
    { x: 10, string: 0, fret: 0, fallback_zero: true,
      component: { x: 10 }, source: :component }.merge(changes)
  end

  def call(method, *args)
    @recognizer.send(method, *args)
  end

  test "a slide stroke needs vertical movement rather than just horizontal ink" do
    pixels = "\xff".b * (100 * 100)
    (20..40).each { |x| pixels.setbyte(30 * 100 + x, 0) }
    assert_not call(:raster_slide_stroke?, pixels, 100, 0, 60, 50)
    (20..40).each { |x| pixels.setbyte((30 + (x - 20) / 2) * 100 + x, 0) }
    assert call(:raster_slide_stroke?, pixels, 100, 0, 60, 50)
    assert_not call(:raster_slide_stroke?, pixels, 100, 0, 20, 50)
    assert_not call(:raster_slide_stroke?, "\xff".b * 10_000, 100, 0, 60, 50)
  end

  test "a gray scan recovers the open-string slide origin only with nearby matching evidence" do
    [ true, false ].each do |stroke|
      origin = note
      target = note(x: 30, fret: 4, fallback_zero: false)
      @recognizer.stub(:raster_slide_stroke?, stroke) do
        call(:recover_gray_slide_origins!, [ origin, target ], nil, 100, 0, [ 50 ], 1)
      end
      assert_equal(stroke ? 2 : 0, origin[:fret])
      assert_equal(stroke ? false : true, origin[:fallback_zero])
      assert_equal stroke, !!origin[:raster_slide]
    end
    [ { grace: true }, { fallback_zero: false }, { fret: 1 } ].each do |changes|
      origin = note(**changes)
      @recognizer.stub(:raster_slide_stroke?, ->(*) { flunk "No stroke should be checked" }) do
        call(:recover_gray_slide_origins!, [ origin, note(x: 30, fret: 4) ], nil, 100, 0, [ 50 ], 1)
      end
      assert_nil origin[:raster_slide]
    end
    [ note(x: 40, fret: 4), note(x: 30, fallback_zero: false), note(x: 30, fret: 4, string: 1) ].each do |target|
      origin = note
      @recognizer.stub(:raster_slide_stroke?, true) do
        call(:recover_gray_slide_origins!, [ origin, target ], nil, 100, 0, [ 50 ], 1)
      end
      assert_equal 0, origin[:fret]
    end
  end

  test "a gray scan recovers slide destinations without relabelling distant or already connected notes" do
    [ true, false ].each do |stroke|
      origin = note(x: 0, fret: 2, fallback_zero: false)
      target = note(x: 40, component: { x: 40 })
      @recognizer.stub(:raster_slide_stroke?, stroke) do
        call(:recover_gray_slide_destinations!, [ origin, target ], nil, 100, 0, [ 50 ], 1)
      end
      assert_equal(stroke ? 4 : 0, target[:fret])
      assert_equal stroke, !!origin[:raster_slide]
    end
    [ { component: nil }, { fallback_zero: false }, { fret: 3 } ].each do |changes|
      target = note(**changes)
      call(:recover_gray_slide_destinations!, [ target ], nil, 100, 0, [ 50 ], 1)
      assert_nil target[:raster_slide]
    end
    [ note(x: 0, fret: 2, raster_slide: true), note(x: 0, fret: 2, string: 1), note(x: -100, fret: 2) ].each do |origin|
      target = note
      @recognizer.stub(:raster_slide_stroke?, true) do
        call(:recover_gray_slide_destinations!, [ origin, target ], nil, 100, 0, [ 50 ], 1)
      end
      assert_equal 0, target[:fret]
    end
  end

  test "pull-off recovery requires a nearby lower fret and an explicit P to change four to three" do
    [ [ 3, [], true ], [ 4, [], false ], [ 4, [ { text: "P", x: 20 } ], true ],
      [ 4, [ { text: "H", x: 20 } ], false ], [ 4, [ { text: "P", x: 200 } ], false ] ].each do |fret, texts, marked|
      origin = note(fret: fret)
      call(:recover_gray_pull_off_frets!, [ origin, note(x: 30, fret: 2) ], texts)
      assert_equal marked, !!origin[:raster_pull_off]
      assert_equal(marked ? 3 : fret, origin[:fret])
    end
    [ note(x: 50, fret: 2), note(x: 30, fret: 1), note(x: 30, fret: 2, string: 1) ].each do |target|
      origin = note(fret: 3)
      call(:recover_gray_pull_off_frets!, [ origin, target ], [])
      assert_nil origin[:raster_pull_off]
    end
  end

  test "grace cleanup removes only nearby lower-string fallback artifacts" do
    grace = note(grace: true, fallback_zero: false)
    artifact = note(string: 1)
    genuine = note(string: 1, fallback_zero: false)
    distant = note(x: 30, string: 1)
    assert_equal [ grace, genuine, distant ], call(:remove_gray_grace_artifacts, [ grace, artifact, genuine, distant ])
    components = [ { x: 20 }, { x: 0 }, { x: 5 }, { x: 24 } ]
    assert_equal [ [ components[1], components[2] ], [ components[0], components[3] ] ], call(:cluster_components_by_x, components)
  end

  test "confident glyphs replace duplicate fallback zeroes while grace notes stay distinct" do
    fallback = note
    glyph = note(x: 12, source: :glyph, fret: 4, fallback_zero: false)
    grace = note(x: 12, grace: true)
    assert_equal [ glyph, grace ], call(:deduplicate_raster_notes, [ fallback, glyph, grace ])
    assert_equal [ glyph ], call(:deduplicate_raster_notes, [ glyph, fallback ])
  end
end
