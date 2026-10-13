require "test_helper"

class Tef2FullMusicxmlBoundariesTest < ActiveSupport::TestCase
  def note(**changes)
    { index: 0, component_index: 0, measure: 0, position: 0, string: 0, fret: 2,
      tef2_duration: 256, is_chord: false }.merge(changes)
  end

  def document(**changes)
    parsed = { measures: 1, notes: [ note ], annotations: {}, tempo: 120,
               strings: 5, time_signature: { numerator: 4, denominator: 4 } }
    Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed.merge(changes)))
  end

  test "other parts follow key and meter changes including a key-only change" do
    signatures = [ { numerator: 4, denominator: 4 }, { numerator: 3, denominator: 4 }, { numerator: 3, denominator: 4 } ]
    other = { strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ], notes: [ note ] }
    xml = document(measures: 3, measure_keys: [ 1, -1, 2 ], measure_signatures: signatures, other_parts: [ other ])
    %w[P1 P2].each do |part|
      assert_equal %w[1 -1 2], xml.xpath("//part[@id='#{part}']/measure/attributes/key/fifths").map(&:text)
      assert_equal %w[4 3], xml.xpath("//part[@id='#{part}']/measure/attributes/time/beats").map(&:text)
    end
    assert_equal %w[2880 2880], xml.xpath("//part[@id='P2']/measure[2]/note/duration").map(&:text)
  end

  test "a second banjo uses its own fifth-string capo and pitched channels skip drums" do
    other = { strings: 5, tuning: [ 62, 59, 55, 50, 67 ], capo: 2,
              notes: [ note(string: 4, fret: 7) ] }
    xml = document(other_parts: [ other, other.merge(banjo5: 3) ] + Array.new(7) { other.merge(strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ]) })
    assert_equal %w[1 2 3 4 5 6 7 8 9 11], xml.xpath("//midi-channel").map(&:text)
    assert_equal "5", xml.at_xpath("//part[@id='P2']//technical/fret").text
    assert_equal "4", xml.at_xpath("//part[@id='P3']//technical/fret").text
  end

  test "a non-banjo main part defaults to guitar and rights need no miscellaneous fields" do
    xml = document(no_banjo: true, strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ], copyright: "Public domain", internet_link: "https://example.test/score")
    assert_equal "26", xml.at_xpath("//midi-program").text
    assert_equal "Public domain", xml.at_xpath("//rights").text
    assert_equal "https://example.test/score", xml.at_xpath("//source").text
    assert_nil xml.at_xpath("//miscellaneous")
  end

  test "an ending spanning bars is drawn once and Fine and Da Capo are copied to every part" do
    bars = Array.new(3) { Tef2::ReadingList.blank_bar.merge(endings: [ 1 ]) }
    bars[2].merge!(fine: true, dacapo: true)
    xml = document(measures: 3, reading_guides: bars,
      other_parts: [ { strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ], notes: [ note ] } ])
    %w[P1 P2].each do |part|
      assert_equal %w[start stop], xml.xpath("//part[@id='#{part}']//ending").map { |ending| ending["type"] }
      assert_equal "yes", xml.at_xpath("//part[@id='#{part}']/measure[3]/sound[@fine]")["fine"]
      assert_equal "yes", xml.at_xpath("//part[@id='#{part}']/measure[3]/sound[@dacapo]")["dacapo"]
      assert_empty xml.xpath("//part[@id='#{part}']//repeat | //part[@id='#{part}']//bar-style")
    end
  end

  test "unanchored fingerings and unknown secondary effects retain their metadata" do
    xml = document(notes: [ note(modern_tabledit: true, effect2: 10, grace: true, grace_note_fret: 0, grace_note_effect: 0) ],
      annotations: { 0 => 164 }, fingering_marks: [ { string: 2, combo: 4, position: 0, measure: 0 } ],
      chords: [ { measure: 0, position: 0, name: "G", string: 6 } ])
    assert_nil xml.at_xpath("//direction[direction-type/other-direction]/offset")
    assert_includes xml.xpath("//other-technical").map(&:text), "TEF effect2 10"
    refute_includes xml.xpath("//other-technical").map(&:text), "TEF grace effect 0"
    assert_equal "3", xml.at_xpath("//fingering[@placement='above']").text
    assert_nil xml.at_xpath("//harmony")["data-playtab-string"]
  end

  test "an orphan tie is preserved without inventing a destination" do
    last = note(tie: true)
    assert_empty Tef2::FullMusicxmlBuilder.send(:build_tie_pairs, { 0 => [ last ], 1 => [] })
    xml = document(notes: [ last ])
    assert_empty xml.xpath("//tie | //tied")
  end

  test "simultaneous notes in separate voices back up within each staff" do
    xml = document(notes: [ note(voice: 1), note(index: 1, component_index: 1, string: 1, voice: 2) ])
    assert_equal %w[960 3840 960], xml.xpath("//backup/duration").map(&:text)
    assert_equal %w[1 2 1 2], xml.xpath("//note[not(rest)]/voice").map(&:text)
  end
end
