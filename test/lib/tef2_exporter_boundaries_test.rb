require "test_helper"

class Tef2ExporterBoundariesTest < ActiveSupport::TestCase
  Exporter = Tef2::Exporter
  Model = Exporter::Model

  def element(xml)
    Nokogiri::XML(xml).root
  end

  def model(**changes)
    Model.new(**{
      title: "Boundaries", tempo: 120, tuning: [ 62, 59, 55, 50, 67 ],
      measures: [ { numerator: 4, denominator: 4 } ],
      notes: [ { measure: 0, position: 0, duration: 256, string: 0, fret: 0 } ],
      texts: [], chords: [], lyrics: nil, warnings: []
    }.merge(changes))
  end

  def tab_note(fret: 0, string: 1, staff: nil, extra: "")
    "<note>#{extra}<duration>4</duration>#{staff ? "<staff>#{staff}</staff>" : ""}<notations><technical><string>#{string}</string><fret>#{fret}</fret></technical></notations></note>"
  end

  def part(id: "P1", strings: 5, content: tab_note)
    tunings = (1..strings).map { |line| "<staff-tuning line='#{line}'><tuning-step>C</tuning-step><tuning-octave>4</tuning-octave></staff-tuning>" }.join
    "<part id='#{id}'><measure><attributes><divisions>4</divisions><staff-details><staff-lines>#{strings}</staff-lines>#{tunings}</staff-details></attributes>#{content}</measure></part>"
  end

  def document_xml(parts, metadata: "")
    "<score-partwise><identification><miscellaneous>#{metadata}</miscellaneous></identification>#{parts}</score-partwise>"
  end

  test "rejects invalid source shapes roots and empty scores" do
    [ nil, 1, "score" ].each { |value| assert_raises(Exporter::Invalid) { Model.from(value) } }
    [ nil, 1, "<score-partwise>", "<other/>", "<score-partwise/>", "<score-partwise><part/></score-partwise>" ].each do |source|
      assert_raises(Exporter::Invalid) { Exporter.export({ "version" => 2, "source" => source }) }
    end
    assert_raises(Exporter::Invalid) { Model.from_native("version" => 2) }
    [ nil, [], "bad" ].each do |measures|
      assert_raises(Exporter::Invalid) { Model.from_native("version" => 1, "measures" => measures) }
    end
    assert_raises(Exporter::Invalid) { Model.from_native("version" => 1, "measures" => [ { "beats" => [] } ]) }
    assert_raises(Exporter::Invalid) { Model.from_native("version" => 1, "measures" => [ { "beats" => Array.new(4) { { "notes" => [] } } } ]) }
  end

  test "rejects tuning measure and note limits before encoding" do
    [ [], Array.new(13, 60), [ -1 ], [ 256 ] ].each { |tuning| assert_raises(Exporter::Invalid) { model(tuning: tuning) } }
    [ [], Array.new(513) { { numerator: 4, denominator: 4 } } ].each { |measures| assert_raises(Exporter::Invalid) { model(measures: measures) } }
    [ { string: -1 }, { string: 5 }, { fret: -1 }, { fret: 50 }, { measure: -1 }, { measure: 1 } ].each do |change|
      assert_raises(Exporter::Invalid) { model(notes: [ model.notes.first.merge(change) ]) }
    end
    Model.stub(:from, model) do
      assert_raises(Exporter::Invalid) { Exporter.export({}, version: "unknown") }
    end
  end

  test "warns when legacy texts exceed count and byte limits" do
    texts = 256.times.map { |index| { measure: 0, position: index * 4, text: "Text #{index}" } }
    texts.first[:text] = "x" * 254
    Model.stub(:from, model(texts: texts)) do
      result = Exporter.export({}, version: "tef2")
      assert_includes result[:warnings], "TEF2 holds 255 different texts; the others are left out."
      assert_includes result[:warnings], "TEF2 keeps texts to 253 characters; longer ones are shortened."
      parsed = Tef2::FullParser.parse(result[:bytes])
      assert_equal 255, parsed[:texts].length
      assert_equal 253, parsed[:texts].map { |text| text[:text].bytesize }.max
    end
  end

  test "an unrepresentable legacy reading list warns and writes in written order" do
    Model.stub(:from, model(reading_list: [ [ 0, 1 ] ])) do
      result = Exporter.export({}, version: "tef2")
      assert_includes result[:warnings], "TEF2 export writes the measures in written order; repeats, endings and jumps are not represented."
    end
  end

  test "tuning and meter helpers retain fallbacks for incomplete metadata" do
    fallback = { numerator: 3, denominator: 4 }
    [ "<measure/>", "<measure><attributes><time><beats>3</beats></time></attributes></measure>", "<measure><attributes><time><beat-type>4</beat-type></time></attributes></measure>" ].each do |xml|
      assert_equal fallback, Model.time_signature(element(xml), fallback)
    end
    assert_nil Model.read_tuning(element("<measure/>"))
    assert_nil Model.read_tuning(element("<measure><attributes><staff-details><staff-tuning><tuning-step>H</tuning-step></staff-tuning></staff-details></attributes></measure>"))
    assert_nil Model.read_tempo(element("<measure/>"))
    assert_equal 120, Model.read_tempo(element("<measure><direction><direction-type><metronome><per-minute>120</per-minute></metronome></direction-type></direction></measure>"))
  end

  test "primary effects distinguish combination effects from their secondary rendering" do
    examples = [
      [ "<technical><other-technical>TEF legato 2</other-technical></technical>", 0, 2 ],
      [ "<technical><other-technical>TEF slide</other-technical></technical>", 0, 3 ],
      [ "<technical><other-technical>TEF brush</other-technical></technical>", 0, 5 ],
      [ "<technical><other-technical>TEF muted</other-technical></technical>", 0, 8 ],
      [ "<technical><harmonic><natural/></harmonic></technical>", 0, 6 ],
      [ "<technical><harmonic><natural/></harmonic></technical>", 6, 0 ],
      [ "<technical><harmonic><artificial/></harmonic></technical>", 0, 7 ],
      [ "<technical><harmonic><artificial/></harmonic></technical>", 7, 0 ],
      [ "<technical><tap/></technical>", 0, 9 ],
      [ "<ornaments><wavy-line/></ornaments>", 0, 10 ],
      [ "<ornaments><tremolo/></ornaments>", 0, 11 ],
      [ "<arpeggiate/>", 0, 14 ],
      [ "<arpeggiate/>", 3, 0 ],
      [ "<arpeggiate/><technical><other-technical>TEF effect2 3</other-technical></technical>", 0, 0 ]
    ]
    examples.each do |marks, secondary, expected|
      assert_equal expected, Model.primary_effect(element("<note><notations>#{marks}</notations></note>"), secondary), marks
    end
    assert_equal 15, Model.primary_effect(element("<note><notehead>x</notehead></note>"), 0)
    assert_equal 0, Model.primary_effect(element("<note><notehead>x</notehead></note>"), 10)
  end

  test "warns specifically when TEF cannot retain slide-in direction or Guitar Pro album fields" do
    source = element("<score-partwise><identification><miscellaneous><miscellaneous-field name='playtab-gp-album'>Album</miscellaneous-field><miscellaneous-field name='playtab-gp-instructions'>Capo 2</miscellaneous-field></miscellaneous></identification><part><measure><note><notations><technical><other-technical>TEF slide /</other-technical></technical></notations></note><note><notations><technical><other-technical>TEF slide \\</other-technical></technical></notations></note></measure></part></score-partwise>")
    warnings = Model.loss_warnings(source, nil, [], [])
    assert_includes warnings, "TEF export does not preserve the direction of slide-ins from above or below."
    assert_includes warnings, "Album and instructions are not represented in TEF export."
    refute_includes warnings, "Some MusicXML techniques are not represented in the selected TEF export."
  end

  test "secondary effects read standard notation and imported labels" do
    [ [ "TEF let ring", 1 ], [ "TEF slap", 2 ], [ "TEF fade in", 8 ], [ "TEF fade out", 9 ] ].each do |label, expected|
      note = element("<note><notations><technical><other-technical>#{label}</other-technical></technical></notations></note>")
      assert_equal expected, Model.secondary_effect(note, note.at_xpath("./notations/technical"))
    end
    assert_equal 4, Model.secondary_effect(element("<note><notehead parentheses='yes'>normal</notehead></note>"), nil)
    assert_equal 7, Model.secondary_effect(element("<note><notations><articulations><staccato/></articulations></notations></note>"), nil)
    assert_equal 0, Model.secondary_effect(element("<note/>"), nil)
  end

  test "chord metadata rejects missing out-of-range and incomplete diagrams" do
    assert_nil Model.metadata_string(nil)
    assert_nil Model.metadata_string(-1)
    assert_nil Model.metadata_string(5)
    assert_equal 0, Model.metadata_string("0")
    assert_nil Model.metadata_first_fret(nil)
    assert_nil Model.metadata_first_fret(0)
    assert_equal 2, Model.metadata_first_fret("2")
    [ nil, "0,1", "0,1,2,3,50", "-2,1,2,3,4" ].each { |value| assert_nil Model.chord_strings(value) }
    assert_equal [ 0, 1, 2, 3, -1 ], Model.chord_strings("0,1,2,3,-1")
    assert_equal "", Model.chord_name(element("<harmony/>"))
    assert_equal "Bbminor", Model.chord_name(element("<harmony><root><root-step>B</root-step><root-alter>-1</root-alter></root><kind>minor</kind></harmony>"))
  end

  test "notes without technical metadata use neutral effects and retain note timing" do
    note = Model.note_from_xml(element("<note/>"), 0, 4, 32, 1, 3)
    assert_equal [ 4, 32, 0, 3, 0, 0, nil, nil ], note.values_at(:position, :duration, :string, :fret, :effect1, :effect2, :fingering, :duration_code)
    node = element("<note><notations><technical><bend/><fingering>T</fingering><other-technical>TEF duration code 3 of 64</other-technical></technical></notations></note>")
    note = Model.note_from_xml(node, 0, 0, 32, 1, 3)
    assert_equal 12, note[:effect1]
    assert_equal 0, note[:left_finger]
    assert_nil note[:duration_code]
  end

  test "loss reporting detects extra voices unsupported notation and rounded timing" do
    xml = Nokogiri::XML("<score-partwise><part><measure><note><voice>1</voice></note><note><voice>2</voice></note><note><voice>3</voice><lyric><text>Sing</text></lyric><notations><articulations><accent/></articulations></notations></note></measure></part></score-partwise>")
    warnings = Model.loss_warnings(xml, nil, [ { position: 1, duration: 4 } ], [ { numerator: 4, denominator: 4 } ])
    assert warnings.any? { |warning| warning.include?("two voices") }
    assert warnings.any? { |warning| warning.include?("techniques") }
    assert warnings.any? { |warning| warning.include?("Timed lyrics") }
    assert warnings.any? { |warning| warning.include?("rounded") }
  end

  test "legacy encoding rejects incompatible meters and avoids occupied markers" do
    assert_raises(Exporter::Invalid) { Exporter::LegacyWriter.build(model(measures: [ { numerator: 4, denominator: 3 } ])) }
    entries = []
    occupied = (0...5).to_h { |position| [ position, true ] }
    grid = Exporter::LegacyWriter::Grid.new(5, 1, [])
    Exporter::LegacyWriter.add_marker_entries(entries, occupied, [ { measure: 0, position: 0, text: "full" } ], (0..4).to_a, grid) { flunk "No marker should fit" }
    assert_empty entries
    assert_equal [], Exporter::TableditWriter.content_section(model(notes: []))[4..]
  end

  test "TEF3 fingering encoding clamps unsupported combinations and preserves placement" do
    writer = Exporter::TableditWriter
    record = writer.note_record(model.notes.first.merge(left_finger: 4, right_hand: "P"))
    assert_operator record[6] & 0x1F, :<=, 31
    record = writer.note_record(model.notes.first.merge(stroke: 7, notation_fingering_placement: 2, left_finger: 1))
    assert_equal 14, record[6] & 0x1F
    assert_equal 7, record[6] >> 5
    assert_equal 3, writer.note_record(model.notes.first.merge(fingering: 2))[6]
  end

  test "a pick stroke set as an up-bow or down-bow exports as TablEdit's stroke, unless the note keeps its own" do
    up = element("<note><duration>4</duration><notations><technical><string>1</string><fret>0</fret><up-bow/></technical></notations></note>")
    down = element("<note><duration>4</duration><notations><technical><string>1</string><fret>0</fret><down-bow/></technical></notations></note>")
    kept = element("<note><duration>4</duration><notations><technical><string>1</string><fret>0</fret><up-bow/><other-technical>TEF stroke 1</other-technical></technical></notations></note>")
    assert_equal 3, Model.note_from_xml(up, 0, 0, 32, 1, 3)[:stroke]
    assert_equal 4, Model.note_from_xml(down, 0, 0, 32, 1, 3)[:stroke]
    assert_equal 1, Model.note_from_xml(kept, 0, 0, 32, 1, 3)[:stroke]
    assert_equal 0, Model.note_from_xml(element("<note><duration>4</duration><notations><technical><string>1</string><fret>0</fret></technical></notations></note>"), 0, 0, 32, 1, 3)[:stroke]
  end

  test "exports the selected five-string part and reports omitted non-tab parts" do
    source = document_xml(part(id: "P1", content: tab_note(fret: 1)) + part(id: "P2", content: tab_note(fret: 2)) + "<part id='P3'><measure/></part>",
      metadata: "<miscellaneous-field name='playtab-edited-part'>P2</miscellaneous-field>")
    selected = Model.from_musicxml({ "source" => source }, edited_banjo: true)
    assert_equal 2, selected.notes.first[:fret]
    assert_equal 1, selected.other_parts.length
    assert_includes selected.warnings, "1 other part is not tablature with the banjo part's measures and is not exported."
    source = source.sub("</score-partwise>", "<part id='P4'><measure/></part></score-partwise>")
    assert_includes Model.from_musicxml({ "source" => source }).warnings, "2 other parts are not tablature with the banjo part's measures and are not exported."
  end

  test "rejects empty tab and missing non-banjo tuning while allowing fallback banjo tuning" do
    assert_raises(Exporter::Invalid) { Model.from_musicxml({ "source" => document_xml(part(content: "")) }) }
    source = document_xml("<part><measure><attributes><staff-details><staff-lines>4</staff-lines></staff-details></attributes>#{tab_note}</measure></part>")
    assert_raises(Exporter::Invalid) { Model.from_musicxml({ "source" => source }) }
    source = source.sub("<staff-lines>4", "<staff-lines>5")
    assert_equal Tef2::FullMusicxmlBuilder::DEFAULT_TUNING, Model.from_musicxml({ "source" => source }).tuning
    source = "<score-partwise><part>#{'<measure/>' * 513}</part></score-partwise>"
    assert_raises(Exporter::Invalid) { Model.from_musicxml({ "source" => source }) }
  end

  test "unlisted other instruments use default sound and drums transpose their lane tuning" do
    xml = Nokogiri::XML(document_xml(part(strings: 4)))
    other = Model.read_other_part(xml, xml.at_xpath("//part"), 1)
    assert_equal 25, other[:midi_voice]
    assert_equal 0, other[:midi_bank]
    assert_equal "", other[:name]
    assert_equal [ 60 ] * 4, other[:tuning]
    drums = Model.read_other_part(xml, xml.at_xpath("//part"), 1, percussion: true)
    assert_equal 0, drums[:midi_voice]
    assert_equal [ 72 ] * 4, drums[:tuning]
    assert_nil Model.read_other_part(xml, xml.at_xpath("//part"), 2)
  end

  test "note parsing handles missing staff technical fields and timing movements" do
    content = tab_note(staff: 2) + "<backup/><forward/>" +
      "<note><duration>4</duration></note><note><staff>2</staff><duration>4</duration></note>" +
      "<note><staff>2</staff><notations><technical><string>1</string></technical></notations></note>" +
      tab_note(fret: -1, staff: 2) + tab_note(string: 9, staff: 2)
    xml = Nokogiri::XML(document_xml(part(content: content)))
    parsed = Model.from_musicxml({ "source" => xml.to_xml })
    assert_equal [ 0, 0 ], parsed.notes.map { |note| note[:fret] }
    assert_equal [ 0, 256 ], parsed.notes.map { |note| note[:position] }
    other = Model.read_other_part(xml, xml.at_xpath("//part"), 1)
    assert_equal 2, other[:notes].length
  end

  test "tempo deduplication and playback words preserve only actual score texts" do
    content = "<direction><direction-type><words>D.C.</words></direction-type><sound dacapo='yes'/></direction>" +
      "<direction><direction-type><metronome><per-minute>0</per-minute></metronome></direction-type><offset>4</offset></direction>" * 2 +
      "<direction data-playtab-string='0'><direction-type><other-direction>TEF fingering mark 3</other-direction></direction-type></direction>" +
      tab_note
    parsed = Model.from_musicxml({ "source" => document_xml(part(content: content)) })
    assert_empty parsed.texts
    assert_empty parsed.tempo_changes
    assert_equal 0, parsed.fingering_marks.first[:position]
  end

  test "overlong preserved reading lists fall back to written order" do
    fields = { "playtab-tef-reading-list" => Array.new(97, "1-1").join(","), "playtab-tef-reading-shown" => "", "playtab-tef-reading-measures" => "1" }
    metadata = fields.map { |name, value| "<miscellaneous-field name='#{name}'>#{value}</miscellaneous-field>" }.join
    parsed = Model.from_musicxml({ "source" => document_xml(part, metadata: metadata) })
    assert_empty parsed.reading_list
    assert_includes parsed.warnings, "The playing order needs more than 96 reading-list ranges; the TEF plays in written order."
  end

  test "raw annotations survive only while they agree with the displayed finger" do
    node = element("<note><notations><technical><fingering>1</fingering><other-technical>TEF annotation 3</other-technical><other-technical>TEF effect1 65</other-technical><hammer-on type='start'/></technical></notations></note>")
    parsed = Model.note_from_xml(node, 0, 0, 32, 1, 3)
    assert_equal 2, parsed[:annotation]
    assert_equal 65, parsed[:effect1]
    assert_equal 1, Model.structural_effect(1)
    assert_equal "C#", Model.chord_name(element("<harmony><root><root-step>C</root-step><root-alter>1</root-alter></root><kind>major</kind></harmony>"))
    assert_nil Model.read_tuning(element("<measure><attributes><staff-details><staff-tuning/></staff-details></attributes></measure>"))
  end

  test "legacy palette marks cannot overwrite full strings or refer past the last measure" do
    notes = 5.times.map { |string| model.notes.first.merge(string: string) }
    marks = [ { measure: 0, position: 0, string: 0, bytes: [ 28, 0, 0, 0 ] }, { measure: 1, position: 0, string: 0, bytes: [ 28, 0, 0, 0 ] } ]
    assert_equal 5, Exporter::LegacyWriter.components_for(model(notes: notes, tef2_marks: marks), Exporter::TableditWriter.instrument_layout(model(notes: notes)), 5).length
    assert_raises(Exporter::Invalid) { Exporter::LegacyWriter.build(model(other_parts: Array.new(11) { { strings: 12, notes: [] } })) }
    component = Exporter::LegacyWriter.note_component(model.notes.first.merge(tuplet: true))
    assert_equal Tef2::FullParser.duration_code_for(256, tuplet: true), component[3] & 0x1F
  end

  test "instrument metadata keeps an explicit capo output and nonlegacy program 105" do
    listed = "<part-list><score-part id='P1'><midi-instrument><midi-program>105</midi-program></midi-instrument></score-part></part-list>"
    source = document_xml(listed + part.sub("<staff-lines>", "<capo>3</capo><staff-lines>"),
      metadata: "<miscellaneous-field name='playtab-tef-output'>42</miscellaneous-field>")
    xml = Nokogiri::XML(source)
    other = Model.read_other_part(xml, xml.at_xpath("//part"), 1)
    assert_equal 3, other[:capo]
    assert_equal 104, other[:midi_voice]
    main = Model.from_musicxml({ "source" => source })
    assert_equal 42, main.instrument[:output]
    assert_equal 104, main.instrument[:midi_voice]
  end
end
