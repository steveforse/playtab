require "test_helper"

class Tef2FullMusicxmlBuilderTest < ActiveSupport::TestCase
  test "emits MusicXML element names and pitches alphaTab can import" do
    parsed = {
      measures: 1,
      notes: [
        {
          index: 0,
          component_index: 0,
          measure: 0,
          position: 0,
          string: 2,
          fret: 0,
          technique: 0,
          tef2_duration: 256,
          is_chord: false,
          voice: 2
        }
      ],
    annotations: { 0 => 6 },
      texts: [ { measure: 0, position: 64, string: 3, text: "Verse" } ],
      lyrics_text: "LYRICS & CHORDS\n\nVERSE\nCm\nThere once was a ship",
      chords: [ { measure: 0, position: 64, string: 2, name: "C min", strings: [ 0, 0, 0, 0, -1 ], first_fret: 1 } ],
      time_signature: { numerator: 4, denominator: 4 },
      tempo: 120,
      strings: 5,
      tuning: [ 63, 60, 55, 48, 67 ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))

    assert_empty document.xpath("//*[contains(name(), '_')]")
    assert_equal "P1", document.at_xpath("//part-list/score-part")["id"]
    assert_equal "2", document.at_xpath("//part/measure/attributes/staves").text
    assert_equal "yes", document.at_xpath("//staff-details")["print-object"]
    assert_equal "E", document.at_xpath("//staff-details/staff-tuning[last()]/tuning-step").text
    assert_equal "-1", document.at_xpath("//staff-details/staff-tuning[last()]/tuning-alter").text
    assert_equal "120", document.at_xpath("//direction/direction-type/metronome/per-minute").text
    assert_equal "Verse", document.at_xpath("//direction/direction-type/words").text
    assert_equal [ "240", "240" ], document.xpath("//direction/offset").map(&:text)
    assert_equal [ "3", "3" ], document.xpath("//direction/@data-playtab-string").map(&:value)
    assert_equal 2, document.xpath("//harmony").length
    assert_equal [ "240", "240" ], document.xpath("//harmony/offset").map(&:text)
    assert_equal [ "2", "2" ], document.xpath("//harmony/@data-playtab-string").map(&:value)
    assert_equal [ "0,0,0,0,-1", "0,0,0,0,-1" ], document.xpath("//harmony/@data-playtab-strings").map(&:value)
    assert_equal [ "1", "1" ], document.xpath("//harmony/@data-playtab-first-fret").map(&:value)
    assert_equal "C", document.at_xpath("//harmony/root/root-step").text
    assert_equal " min", document.at_xpath("//harmony/kind")[:text]
    assert_equal "TEF fingering T", document.at_xpath("//other-technical").text
    assert_equal 2, document.xpath("//note[voice='2']").length
    assert_includes document.at_xpath("//miscellaneous-field[@name='playtab-lyrics']").text, "There once was a ship"
    assert_empty document.xpath("//lyric")
    assert_empty document.xpath("//harmony/frame")
    assert_empty document.xpath("//harmony[@print-frame]")

    note_pitch = document.at_xpath("//part/measure/note/pitch")
    assert_equal "G", note_pitch.at_xpath("step").text
    assert_equal "3", note_pitch.at_xpath("octave").text
    assert_equal "0", note_pitch.at_xpath("alter").text
  end

  test "displays 5th-string frets relative to the capo and writes the capo" do
    parsed = {
      measures: 1,
      notes: [
        { index: 0, component_index: 0, measure: 0, position: 0, string: 4, fret: 4, tef2_duration: 128, is_chord: false, voice: 1 },
        { index: 1, component_index: 0, measure: 0, position: 128, string: 4, fret: 1, tef2_duration: 128, is_chord: false, voice: 1 },
        { index: 2, component_index: 0, measure: 0, position: 256, string: 0, fret: 4, tef2_duration: 128, is_chord: false, voice: 1 }
      ],
      annotations: {},
      texts: [],
      chords: [],
      track_data: [ { capo: 4 } ],
      time_signature: { numerator: 4, denominator: 4 },
      tempo: 120,
      strings: 5,
      # Open G as TablEdit stores it under capo 4: sounding, a major third up.
      tuning: [ 66, 63, 59, 54, 71 ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))

    assert_equal "4", document.at_xpath("//staff-details[@number='2']/capo").text
    refute_includes document.xpath("//direction/direction-type/words").map(&:text), "Capo 4"
    # Tab staff frets: 5th string 4 -> 0 (capo-relative, matching the print),
    # 5th string 1 -> 6 (below the capo: its neck fret, as TablEdit shows
    # it), string 1 fret 4 -> 4.
    assert_equal [ "0", "6", "4" ], document.xpath("//note[./staff='2']/notations/technical/fret").map(&:text)
    # Written pitches follow the shown frets (5th string: 67 + 0 = G4); the
    # capo adds the rest on playback.
    tab_pitch = document.xpath("//note[./staff='2']/pitch").first
    assert_equal "G", tab_pitch.at_xpath("step").text
    assert_equal "4", tab_pitch.at_xpath("octave").text
  end

  test "prints a fingering code with high bits above the tablature" do
    assert_equal "3", Tef2::FullMusicxmlBuilder.placed_fingering(164)
    assert_nil Tef2::FullMusicxmlBuilder.placed_fingering(4)
    assert_nil Tef2::FullMusicxmlBuilder.placed_fingering(0x80 | 7)
  end

  test "writes the open tuning under the capo, as Playtab's capo setting does" do
    # TablEdit stores open G under capo 2 as it sounds: a E A C# E.
    parsed = {
      measures: 1,
      notes: [ { index: 0, component_index: 0, measure: 0, position: 0, string: 1, fret: 2, tef2_duration: 512, is_chord: false, voice: 1 } ],
      annotations: {}, texts: [], chords: [], track_data: [ { capo: 2, banjo5: 2 } ],
      time_signature: { numerator: 4, denominator: 4 }, tempo: 120, strings: 5,
      tuning: [ 64, 61, 57, 52, 69 ],
      other_parts: [ { name: "Guitar", strings: 6, tuning: [ 66, 61, 57, 52, 47, 42 ], capo: 2, midi_voice: 25,
                       notes: [ { index: 0, component_index: 0, measure: 0, position: 0, string: 0, fret: 0, tef2_duration: 512, is_chord: false, voice: 1 } ] } ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))
    tunings = document.xpath("//staff-details[@number='2']").map do |details|
      details.xpath("staff-tuning").map { |node| "#{node.at_xpath('tuning-step').text}#{node.at_xpath('tuning-alter').text}#{node.at_xpath('tuning-octave').text}" }
    end

    # Open G and standard tuning (low to high), each with capo 2.
    assert_equal [ %w[G04 D03 G03 B03 D04], %w[E02 A02 D03 G03 B03 E04] ], tunings
    assert_equal %w[2 2], document.xpath("//staff-details[@number='2']/capo").map(&:text)
    # Pitches are written from the open strings, as the capo'd shape reads:
    # the 2nd string's 2nd fret is Db4 (it sounds Eb4 with the capo on).
    pitch = document.at_xpath("//part[1]//note[./staff='2']/pitch")
    assert_equal [ "D", "-1", "4" ], [ pitch.at_xpath("step").text, pitch.at_xpath("alter")&.text, pitch.at_xpath("octave").text ]
  end

  test "omits the capo direction when no capo is stored" do
    parsed = {
      measures: 1,
      notes: [ { index: 0, component_index: 0, measure: 0, position: 0, string: 4, fret: 4, tef2_duration: 256, is_chord: false, voice: 1 } ],
      annotations: {}, texts: [], chords: [], track_data: [ { capo: 0 } ],
      time_signature: { numerator: 4, denominator: 4 }, tempo: 120, strings: 5, tuning: [ 62, 59, 55, 50, 67 ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))

    refute document.at_xpath("//direction/direction-type/words")
    refute document.at_xpath("//capo")
    # Without a capo, a fretted 5th-string note shows its neck fret, as
    # TablEdit prints it; its pitch stays 4 frets above the open 5th string.
    assert_equal [ "9" ], document.xpath("//note[./staff='2']/notations/technical/fret").map(&:text)
    assert_equal %w[B 4], document.at_xpath("//note[./staff='2']/pitch").then { |pitch| [ pitch.at_xpath("step").text, pitch.at_xpath("octave").text ] }
  end

  test "keeps both staves in step: chord order, chained legato and overhanging notes" do
    note = ->(index, position, string, fret, duration, effect1: 0, chord: false) do
      { index: index, component_index: index, measure: 0, position: position, absolute_position: position, string: string, fret: fret,
        technique: effect1, effect1: effect1, tef2_duration: duration, is_chord: chord, voice: 1 }
    end
    parsed = {
      measures: 1, annotations: {}, texts: [], chords: [], lyrics_text: "", strings: 5, tempo: 120,
      time_signature: { numerator: 2, denominator: 4 }, tuning: [ 62, 59, 55, 50, 67 ],
      notes: [
        # A chord member listed before its main note.
        note.(1, 0, 1, 0, 128, chord: true), note.(0, 0, 0, 0, 128),
        # 0 h 2 p 0 on string 3: the middle note ends one span and starts the next.
        note.(2, 128, 2, 0, 64, effect1: 1), note.(3, 192, 2, 2, 64, effect1: 2), note.(4, 256, 2, 0, 64),
        # Held past the next note and past the barline.
        note.(5, 320, 3, 0, 512), note.(6, 448, 4, 0, 64)
      ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))
    tab = document.xpath("//note[staff='2' and not(rest)]")
    assert_nil tab.first.at_xpath("./chord"), "the main note opens the chord"
    assert_equal %w[hammer-on:stop pull-off:start], tab[3].xpath(".//technical/*[self::hammer-on or self::pull-off]").map { |node| "#{node.name}:#{node['type']}" }
    assert_equal "TEF held 512", tab[5].at_xpath(".//other-technical").text
    assert_equal "480", tab[5].at_xpath("./duration").text
    staff_one = document.xpath("//note[staff='1' and not(chord)]/duration").sum { |node| node.text.to_i }
    assert_equal [ staff_one ], document.xpath("//backup/duration").map { |node| node.text.to_i }
  end

  # Pairs link a note to one up to a few bars on, so they come from all of a
  # part's notes. They are built once per part: rebuilding them for every
  # measure made a long five-part file take seconds to convert.
  test "builds the technique, slide and tie pairs once per part, not once per measure" do
    note = ->(measure, fret, technique) { { index: measure, component_index: measure, measure: measure, position: 0, string: 4, fret: fret, technique: technique, effect1: 0, tef2_duration: 256, is_chord: false, voice: 1 } }
    notes = Array.new(12) { |measure| note.(measure, measure.even? ? 0 : 2, measure.even? ? 1 : 0) }
    parsed = {
      measures: 12, annotations: {}, texts: [], chords: [], lyrics_text: "", strings: 5, tempo: 120,
      time_signature: { numerator: 4, denominator: 4 }, tuning: [ 62, 59, 55, 50, 67 ], track_data: [ { capo: 0 } ], notes: notes,
      other_parts: [ { name: "Guitar", strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ], capo: 0, midi_voice: 25, notes: notes.map { |item| item.dup } } ]
    }
    calls = Hash.new(0)
    builder = Tef2::FullMusicxmlBuilder
    names = %i[build_technique_pairs build_slide_pairs build_tie_pairs]
    originals = names.to_h { |name| [ name, builder.method(name) ] }
    names.each { |name| builder.define_singleton_method(name) { |*args| calls[name] += 1; originals[name].call(*args) } }
    musicxml = begin
      builder.build(parsed)
    ensure
      names.each { |name| builder.define_singleton_method(name, originals[name]) }
    end

    # The banjo and the guitar: two parts, whatever the number of measures.
    assert_equal({ build_technique_pairs: 2, build_slide_pairs: 2, build_tie_pairs: 2 }, calls)
    # The pairs still reach across measures: each hammer-on from an even
    # measure ends on the next one (read on the tab staff).
    banjo = Nokogiri::XML(musicxml).xpath("//part[@id='P1']/measure")
    marks = ->(measure) { measure.xpath("./note[staff='2']//technical/*[self::hammer-on or self::pull-off]").map { |node| "#{node.name}:#{node['type']}" } }
    assert_equal %w[hammer-on:start], marks.(banjo[0])
    assert_equal %w[hammer-on:stop], marks.(banjo[1])
  end

  test "writes the file's other instruments as parts after the banjo" do
    banjo_note = { index: 0, component_index: 0, measure: 0, position: 0, string: 4, fret: 2, technique: 0, effect1: 0, tef2_duration: 256, is_chord: false, voice: 1 }
    guitar_note = { index: 0, component_index: 0, measure: 1, position: 0, string: 4, fret: 2, technique: 0, effect1: 0, tef2_duration: 256, is_chord: false, voice: 1 }
    parsed = {
      measures: 2, annotations: {}, texts: [], chords: [], lyrics_text: "", strings: 5, tempo: 120,
      time_signature: { numerator: 4, denominator: 4 }, tuning: [ 62, 59, 55, 50, 67 ],
      track_data: [ { capo: 3, banjo5: 3 } ], notes: [ banjo_note ],
      other_parts: [ { name: "Guitar", strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ], capo: 0, midi_voice: 25, notes: [ guitar_note ] } ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))
    assert_equal [ [ "P1", "Banjo", "106" ], [ "P2", "Guitar", "26" ] ],
      document.xpath("//score-part").map { |part| [ part["id"], part.at_xpath("part-name").text, part.at_xpath(".//midi-program").text ] }
    guitar = document.at_xpath("//part[@id='P2']")
    assert_equal "6", guitar.at_xpath(".//staff-details/staff-lines").text
    # Beside other parts, the banjo part keeps the file's name for it.
    parsed[:track_data] = [ { capo: 3, banjo5: 3, name: "Vocals..." } ]
    assert_equal "Vocals...", Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed)).at_xpath("//score-part[@id='P1']/part-name").text
    parsed[:other_parts] = []
    assert_equal "Banjo", Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed)).at_xpath("//score-part[@id='P1']/part-name").text
    # Its first measure has no notes: a rest on each staff.
    assert_equal 2, guitar.xpath("./measure[1]/note[rest]").length
    # A guitar's 5th string is not a banjo's: its fret is shown as it is and
    # sounds from its open string.
    tab = guitar.at_xpath("./measure[2]/note[staff='2' and not(rest)]")
    assert_equal "2", tab.at_xpath(".//fret").text
    assert_equal %w[B 2], [ tab.at_xpath("pitch/step").text, tab.at_xpath("pitch/octave").text ]
  end

  test "keeps each part's own texts, and prints lyrics below a chord name on the same beat" do
    note = { index: 0, component_index: 0, measure: 0, position: 0, string: 4, fret: 2, technique: 0, effect1: 0, tef2_duration: 256, is_chord: false, voice: 1 }
    parsed = {
      measures: 1, annotations: {}, lyrics_text: "", strings: 5, tempo: 120, chords: [],
      time_signature: { numerator: 4, denominator: 4 }, tuning: [ 62, 59, 55, 50, 67 ],
      track_data: [ {} ], notes: [ note ],
      texts: [ { measure: 0, position: 0, string: 0, text: "G7", below: false }, { measure: 0, position: 0, string: 4, text: "some - where", below: true } ],
      other_parts: [ { name: "Guitar", strings: 6, tuning: [ 64, 59, 55, 50, 45, 40 ], capo: 0, midi_voice: 25, notes: [ note ],
                       texts: [ { measure: 0, position: 0, string: 0, text: "Riff", below: false } ] } ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))
    banjo = document.xpath("//part[@id='P1']//direction[direction-type/words]").map { |d| [ d["placement"], d.at_xpath("direction-type/words").text ] }.uniq
    assert_equal [ [ "above", "G7" ], [ "below", "some - where" ] ], banjo
    guitar = document.xpath("//part[@id='P2']//direction[direction-type/words]").map { |d| [ d["placement"], d.at_xpath("direction-type/words").text ] }.uniq
    assert_equal [ [ "above", "Riff" ] ], guitar
  end

  test "writes a percussion part on the drum channel and exports it as a TablEdit drum kit" do
    hit = { index: 0, component_index: 0, measure: 0, position: 0, string: 1, fret: 6, technique: 0, effect1: 0, tef2_duration: 256, is_chord: false, voice: 1 }
    banjo_note = hit.merge(string: 0, fret: 0)
    parsed = {
      measures: 1, annotations: {}, texts: [], chords: [], lyrics_text: "", strings: 5, tempo: 120,
      time_signature: { numerator: 4, denominator: 4 }, tuning: [ 62, 59, 55, 50, 67 ], notes: [ banjo_note ],
      # Two drum lines, tuned an octave below TablEdit's values (61, 49): the
      # hit at fret 6 on the second line plays key 43. A capo TablEdit keeps
      # on a drum kit changes nothing.
      other_parts: [ { name: "", percussion: true, strings: 2, tuning: [ 49, 37 ], capo: 2, instrument: 25, notes: [ hit ] } ]
    }

    musicxml = Tef2::FullMusicxmlBuilder.build(parsed)
    document = Nokogiri::XML(musicxml)
    assert_equal [ "Percussion", "10" ], [ document.at_xpath("//score-part[@id='P2']/part-name").text, document.at_xpath("//score-part[@id='P2']//midi-channel").text ]
    drum = document.at_xpath("//part[@id='P2']//note[staff='2' and not(rest)]")
    assert_equal %w[G 2], [ drum.at_xpath("pitch/step").text, drum.at_xpath("pitch/octave").text ]
    assert_nil document.at_xpath("//part[@id='P2']//capo")

    exported = Tef2::Exporter.export({ "version" => 2, "title" => "Drums", "source" => musicxml }, version: "tef3")
    drums = Tef2::TableditV3Parser.parse(exported[:bytes])[:other_parts]
    # Read back as a drum kit with TablEdit's lines (61, 49) and the same hit.
    assert_equal [ [ true, [ 49, 37 ], [ [ 1, 6 ] ] ] ], drums.map { |part| [ part[:percussion], part[:tuning], part[:notes].map { |note| note.values_at(:string, :fret) } ] }
    assert_not_includes exported[:warnings], "Percussion parts are not exported."
    instruments = Tef2::TableditV3Parser.parse_instruments(exported[:bytes].bytes)
    assert_equal [ false, true ], instruments.map { |instrument| instrument[:percussion] }
    assert_equal [ 61, 49 ], instruments.last[:tuning]
  end

  test "moves time on by a chord's first note, not by a member held for a different length" do
    note = ->(index, string, fret, position, ticks, chord) do
      { index: index, component_index: index, measure: 0, position: position, string: string, fret: fret, technique: 0, effect1: 0,
        tef2_duration: ticks, is_chord: chord, voice: 1 }
    end
    # The first note is held three beats (an annotation's length), its
    # chord partner one; the next note starts on beat four.
    parsed = {
      measures: 1, annotations: {}, texts: [], chords: [], lyrics_text: "", strings: 5, tempo: 120,
      time_signature: { numerator: 4, denominator: 4 }, tuning: [ 62, 59, 55, 50, 67 ],
      notes: [ note.(0, 0, 2, 0, 768, false), note.(1, 1, 1, 0, 256, true), note.(2, 2, 0, 768, 256, false) ]
    }
    model = Tef2::Exporter::Model.from({ "version" => 2, "title" => "Held", "source" => Tef2::FullMusicxmlBuilder.build(parsed) })
    assert_equal [ [ 0, 0 ], [ 1, 0 ], [ 2, 768 ] ], model.notes.map { |item| item.values_at(:string, :position) }.sort
  end

  test "writes a chord note's grace note before the chord" do
    note = ->(index, string, fret, chord, grace = {}) do
      { index: index, component_index: index, measure: 0, position: 0, string: string, fret: fret, technique: 0, effect1: 0,
        tef2_duration: 256, is_chord: chord, voice: 1 }.merge(grace)
    end
    parsed = {
      measures: 1, annotations: {}, texts: [], chords: [], lyrics_text: "", strings: 5, tempo: 120,
      time_signature: { numerator: 4, denominator: 4 }, tuning: [ 62, 59, 55, 50, 67 ],
      notes: [ note.(0, 0, 5, false), note.(1, 2, 7, true, grace: true, grace_note_fret: 5, grace_note_effect: 2) ]
    }

    tab = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed)).xpath("//note[staff='2' and not(rest)]")
    # Written between the chord's notes, the grace note would split the chord.
    assert_equal [ [ true, false, "5" ], [ false, false, "5" ], [ false, true, "7" ] ],
      tab.map { |item| [ item.at_xpath("grace").present?, item.at_xpath("chord").present?, item.at_xpath(".//fret").text ] }
  end

  test "uses fret direction for modern legato markers" do
    notes = [
      { component_index: 0, measure: 0, position: 0, absolute_position: 0, string: 2, fret: 0, effect1: 2, effect3: 0, effect2: 0, tef2_duration: 64, modern_tabledit: true },
      { component_index: 1, measure: 0, position: 64, absolute_position: 64, string: 2, fret: 4, effect1: 0, effect3: 0, effect2: 0, tef2_duration: 64, modern_tabledit: true }
    ]

    pairs = Tef2::FullMusicxmlBuilder.send(:build_technique_pairs, { 2 => notes })

    assert_equal "hammer-on", pairs.fetch([ 2, 0 ]).first[:kind]
    assert_equal false, pairs.fetch([ 2, 1 ]).first[:is_start]
  end

  test "pairs legato marks in bar order and within one voice" do
    note = ->(index, measure, position, fret, effect1: 0, voice: 1) do
      { component_index: index, measure: measure, position: position, string: 2, fret: fret, effect1: effect1, technique: effect1, tef2_duration: 128, voice: voice }
    end
    # A 6/4 bar runs past 1024 ticks: the pull-off at 1280 ends at 1408 in
    # the same bar, not at the start of the next bar.
    long_bar = [ note.(0, 0, 1280, 3, effect1: 2), note.(1, 0, 1408, 0), note.(2, 1, 0, 5) ]
    pairs = Tef2::FullMusicxmlBuilder.send(:build_technique_pairs, { 2 => long_bar })
    assert_equal [ [ 2, 0 ], [ 2, 1 ] ], pairs.keys
    assert_equal "pull-off", pairs.fetch([ 2, 1 ]).first[:kind]

    # alphaTab connects notes only within one voice: the note a pull-off ends
    # on joins the first note's voice when it fits there...
    voices = [ note.(0, 0, 0, 2, effect1: 2, voice: 2), note.(1, 0, 128, 0) ]
    assert_equal [ [ 2, 0 ], [ 2, 1 ] ], Tef2::FullMusicxmlBuilder.send(:build_technique_pairs, { 2 => voices }).keys
    assert_equal [ 2, 1 ], voices.last.values_at(:voice, :original_voice)
    # ...and is left undrawn when a note of that voice overlaps it.
    crowded = [ note.(0, 0, 0, 2, effect1: 2, voice: 2), note.(1, 0, 128, 0), note.(2, 0, 128, 0).merge(string: 0, voice: 2) ]
    assert_empty Tef2::FullMusicxmlBuilder.send(:build_technique_pairs, { 2 => crowded.first(2), 0 => [ crowded.last ] })
    assert_equal 2, crowded.first[:unconnected_legato]
  end

  test "renders repeat-table volta spans as ending brackets with a single backward repeat" do
    parsed = {
      measures: 17,
      notes: [],
      annotations: {},
      texts: [],
      chords: [],
      lyrics_text: "",
      time_signature: { numerator: 4, denominator: 4 },
      tempo: 120,
      strings: 5,
      tuning: [ 67, 50, 55, 59, 62 ],
      endings: [
        { measure: 0, is_open: true, is_close: false, ending_number: 0, type: :ending },
        { measure: 15, is_open: false, is_close: false, ending_number: 1, type: :ending, span: true, repeat: true },
        { measure: 16, is_open: false, is_close: false, ending_number: 2, type: :ending, span: true, repeat: false }
      ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))
    measures = document.xpath("//part/measure").map { |m| m["number"] }

    m1 = document.xpath("//part/measure[@number='1']").first
    assert_equal "forward", m1.at_xpath(".//barline[@location='left']/repeat")["direction"]
    assert_nil m1.xpath(".//ending").first

    m16 = document.xpath("//part/measure[@number='16']").first
    left_16 = m16.at_xpath(".//barline[@location='left']/ending")
    assert_equal [ "1", "start" ], [ left_16["number"], left_16["type"] ]
    right_16 = m16.xpath(".//barline[@location='right']").last
    assert_equal [ "1", "stop" ], [ right_16.at_xpath("ending")["number"], right_16.at_xpath("ending")["type"] ]
    assert_equal "backward", right_16.at_xpath("repeat")["direction"]

    m17 = document.xpath("//part/measure[@number='17']").first
    left_17 = m17.at_xpath(".//barline[@location='left']/ending")
    assert_equal [ "2", "start" ], [ left_17["number"], left_17["type"] ]
    assert_equal "stop", m17.xpath(".//barline[@location='right']").last.at_xpath("ending")["type"]
    assert_empty m17.xpath(".//repeat")

    assert_empty document.xpath("//part/measure[not(@number='16')]/barline/repeat[@direction='backward']")
  end

  test "renders verified fingering annotation codes as circled fingers and the thumb label" do
    notes = [ 0, 1, 2 ].map do |index|
      {
        index: index,
        component_index: index,
        measure: 0,
        position: index * 64,
        string: 2,
        fret: 0,
        technique: 0,
        tef2_duration: 256,
        is_chord: false,
        voice: 2
      }
    end
    parsed = {
      measures: 1,
      notes: notes,
      annotations: { 0 => 3, 1 => 5, 2 => 18 },
      texts: [],
      lyrics_text: "",
      chords: [],
      time_signature: { numerator: 4, denominator: 4 },
      tempo: 120,
      strings: 5,
      tuning: [ 63, 60, 55, 48, 67 ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))

    fingerings = document.xpath("//fingering")
    assert_equal [ "2", "4", "2" ], fingerings.map(&:text)
    assert(fingerings.all? { |node| node["enclosure"] == "circle" })
    # Code 18 shows a 2 like code 3, so the code itself is kept for export.
    # The overlapping test notes are written short with their held length.
    assert_equal [ "TEF annotation 18" ], document.xpath("//other-technical").map(&:text).reject { |text| text.start_with?("TEF held ") }
  end

  test "omits annotation codes with no visible TefView rendering" do
    parsed = {
      measures: 1,
      notes: [ 0, 1, 2 ].map do |index|
        {
          index: index,
          component_index: index,
          measure: 0,
          position: index * 64,
          string: 2,
          fret: 0,
          technique: 0,
          tef2_duration: 256,
          is_chord: false,
          voice: 2
        }
      end,
      annotations: { 0 => 1, 1 => 96, 2 => 198 },
      texts: [],
      lyrics_text: "",
      chords: [],
      time_signature: { numerator: 4, denominator: 4 },
      tempo: 120,
      strings: 5,
      tuning: [ 63, 60, 55, 48, 67 ]
    }

    document = Nokogiri::XML(Tef2::FullMusicxmlBuilder.build(parsed))

    assert_empty document.xpath("//fingering")
    # Nothing is drawn, but the codes are kept for export.
    # The overlapping test notes are written short with their held length.
    assert_equal [ "TEF annotation 1", "TEF annotation 96", "TEF annotation 198" ], document.xpath("//other-technical").map(&:text).reject { |text| text.start_with?("TEF held ") }
  end

  test "drops control characters XML cannot carry from TablEdit texts" do
    parsed = {
      measures: 1,
      notes: [ { index: 0, component_index: 0, measure: 0, position: 0, string: 2, fret: 0, technique: 0, tef2_duration: 256, is_chord: false, voice: 2 } ],
      annotations: {},
      texts: [ { measure: 0, position: 0, string: 1, text: "\u0010\u001F\u001F-----" } ],
      lyrics_text: "Verse\tone\nline\u0001",
      title: "Reel\u0002",
      chords: [],
      time_signature: { numerator: 4, denominator: 4 },
      tempo: 120,
      strings: 5,
      tuning: [ 63, 60, 55, 48, 67 ]
    }

    document = Nokogiri::XML::Document.parse(Tef2::FullMusicxmlBuilder.build(parsed)) { |config| config.strict.nonet }

    assert_equal "-----", document.at_xpath("//direction/direction-type/words").text
    assert_equal "Reel", document.at_xpath("//work/work-title").text
    # Tabs and line breaks are valid XML and stay.
    assert_equal "Verse\tone\nline", document.at_xpath("//miscellaneous-field[@name='playtab-lyrics']").text
  end
end
