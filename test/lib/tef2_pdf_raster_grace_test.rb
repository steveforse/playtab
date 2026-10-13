require "test_helper"
require "tef2/pdf_raster_recognizer"

class Tef2PdfRasterGraceTest < ActiveSupport::TestCase
  Page = Struct.new(:height)
  LINES = [ 20, 44, 68, 92, 116 ].freeze

  setup { @recognizer = Tef2::PdfRasterRecognizer.new }

  def component(**changes)
    { x: 10, y: 12, width: 8, height: 16, area: 80 }.merge(changes)
  end

  def graces(components, values, groups: [], glyphs: [], threshold: Tef2::PdfRasterRecognizer::GRAY_OCR_PIXEL)
    @recognizer.send(:gray_grace_items, components, values, groups, glyphs, 0, 0, LINES, 1, 1, Page.new(150), ocr_threshold: threshold)
  end

  test "a compact grace uses the following fret to distinguish a pull-off from a slide-in" do
    [ [ "2", "4", "pull-off" ], [ "4", "3", "slide-in" ] ].each do |destination, origin, technique|
      components = [ component, component(x: 40, y: 10, width: 12, height: 20) ]
      items = graces(components, [ nil, destination ])
      assert_equal 1, items.length
      assert_equal({ x: 10, y: 130.0, text: origin, end_x: 18, grace: true, grace_technique: technique }, items.first.slice(:x, :y, :text, :end_x, :grace, :grace_technique))
      assert_equal components.first, items.first[:component]
    end
  end

  test "a confident destination glyph takes precedence over failed component OCR" do
    components = [ component, component(x: 40, y: 10, width: 12, height: 20) ]
    group = { row: 0, x0: 40, x1: 53 }
    assert_equal "slide-in", graces(components, [ nil, nil ], groups: [ group ], glyphs: [ "4" ]).first[:grace_technique]
    assert_empty graces(components, [ nil, "2" ], threshold: Tef2::PdfRasterRecognizer::OCR_PIXEL)
  end

  test "ordinary digits unmatched rows distant destinations and unknown frets never become grace notes" do
    destination = component(x: 40, y: 10, width: 12, height: 20)
    [ [ component(height: 8), nil, destination, "2" ],
      [ component(width: 20), nil, destination, "2" ],
      [ component, "7", destination, "2" ],
      [ component(y: 24), nil, destination, "2" ],
      [ component, nil, destination.merge(x: 100), "2" ],
      [ component, nil, destination.merge(y: 34), "2" ],
      [ component, nil, destination, "8" ],
      [ component, nil, destination.merge(x: 0), "2" ] ].each do |source, value, target, target_value|
      assert_empty graces([ source, target ], [ value, target_value ])
    end
    assert_empty graces([ component ], [ nil ])
  end

  test "a compact chord slide recovers both grace digits on their own strings" do
    components = [ component(width: 12, height: 20, y: 10), component(width: 12, height: 20, y: 34),
                   component(x: 40, height: 12, y: 14), component(x: 40, height: 12, y: 38) ]
    @recognizer.stub(:raster_slide_stroke?, true) do
      items = graces(components, [ "2", "2", "2", "4" ])
      assert_equal %w[2 4], items.map { |item| item[:text] }
      assert_equal [ 0, 1 ], items.map { |item| item[:string] }
      assert(items.all? { |item| item[:grace_technique] == "slide-in" })
      assert_equal [ "4" ], graces(components, [ "2", "2", "8", "4" ]).map { |item| item[:text] }
    end
    @recognizer.stub(:raster_slide_stroke?, false) do
      assert_empty graces(components, [ "2", "2", "2", "4" ])
    end
    assert_empty graces(components.last(2), [ "2", "4" ])
    assert_empty graces([ components[2], components[2].merge(x: 42) ], [ "2", "4" ])
  end

  test "glyph grouping rejects remote components and stem fragments from the preceding string" do
    source = component(x: 10, y: 12, width: 12)
    stem = component(x: 10, y: 36, width: 4)
    unrelated = component(x: 50, y: 36, width: 4)
    distant = component(x: 80, y: 200)
    groups = @recognizer.send(:raster_glyph_groups, [ source, stem, unrelated, distant ], 0, LINES, gray_scan: true)
    assert_equal [ { row: 0, x0: 10, x1: 22, max_height: 16 }, { row: 1, x0: 50, x1: 54, max_height: 16 } ], groups
    assert_not @recognizer.send(:raster_stem_fragment?, source, [ source ], 0, LINES, 0)
  end

  test "chord grace recovery rejects remote and undersized source glyphs" do
    destinations = [ component(x: 100, y: 14, height: 12), component(x: 100, y: 38, height: 12) ]
    [ component(x: 0, y: 10, width: 12, height: 20), component(x: 70, y: 10, width: 6, height: 20) ].each do |source|
      assert_empty graces([ source, *destinations ], [ "2", "2", "4" ])
    end
  end
end
