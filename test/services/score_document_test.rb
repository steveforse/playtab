require "test_helper"

class ScoreDocumentTest < ActiveSupport::TestCase
  def native
    { "version" => 1, "title" => "Validation fixture", "tempo" => 96,
      "tuning" => [ 62, 59, 55, 50, 67 ], "fretConvention" => "relative-to-string-nut",
      "measures" => [ { "beats" => Array.new(4) { { "duration" => 4, "notes" => [] } } } ] }
  end

  def imported
    { "version" => 2, "kind" => "musicxml", "title" => "Imported fixture",
      "sourceName" => "fixture.musicxml", "sourceFormat" => "musicxml",
      "source" => "<score-partwise></score-partwise>", "warnings" => [] }
  end

  def rejects(document, message)
    error = assert_raises(ScoreDocument::Invalid) { ScoreDocument.validate!(document) }
    assert_equal message, error.message
  end

  test "rejects malformed native metadata before interpreting beats" do
    rejects(nil, "must be an object")
    rejects(native.merge("version" => 3), "unsupported version")
    [ nil, 12, " ", "x" * 161 ].each { |title| rejects(native.merge("title" => title), "invalid title") }
    [ nil, "96", 96.5, 29, 241 ].each { |tempo| rejects(native.merge("tempo" => tempo), "tempo must be 30–240") }
    rejects(native.merge("tuning" => []), "only open G tuning is supported")
    rejects(native.merge("fretConvention" => "unknown"), "invalid fifth-string convention")
  end

  test "rejects malformed measures beats and note collections" do
    [ nil, [], Array.new(513, {}) ].each { |measures| rejects(native.merge("measures" => measures), "must have 1–512 measures") }
    [ nil, {}, { "beats" => "notes" } ].each { |measure| rejects(native.merge("measures" => [ measure ]), "invalid measure") }
    rejects(native.merge("measures" => [ { "beats" => [] } ]), "invalid beat count")
    [ nil, { "duration" => 8, "notes" => [] } ].each do |beat|
      document = native
      document["measures"][0]["beats"][0] = beat
      rejects(document, "invalid beat duration")
    end
    [ nil, Array.new(6, { "string" => 1, "fret" => 0 }) ].each do |notes|
      document = native
      document["measures"][0]["beats"][0]["notes"] = notes
      rejects(document, "invalid notes")
    end
  end

  test "rejects malformed pitches and duplicate chord strings" do
    [ nil, {}, { "string" => "1", "fret" => 0 }, { "string" => 0, "fret" => 0 },
      { "string" => 6, "fret" => 0 }, { "string" => 1, "fret" => "0" },
      { "string" => 1, "fret" => -1 }, { "string" => 1, "fret" => 23 } ].each do |note|
      document = native
      document["measures"][0]["beats"][0]["notes"] = [ note ]
      rejects(document, "invalid note")
    end
    document = native
    document["measures"][0]["beats"][0]["notes"] = [ { "string" => 1, "fret" => 0 }, { "string" => 1, "fret" => 2 } ]
    rejects(document, "duplicate string in chord")
  end

  test "accepts all supported beat counts and fifth string boundary frets" do
    [ 4, 8, 16 ].each do |duration|
      document = native.merge("measures" => [ { "beats" => Array.new(duration) { { "duration" => duration, "notes" => [] } } } ])
      assert ScoreDocument.validate!(document)
    end
    [ 0, 6, 22 ].each do |fret|
      document = native.merge("fretConvention" => "fifth-string-neck")
      document["measures"][0]["beats"][0]["notes"] = [ { "string" => 5, "fret" => fret } ]
      assert ScoreDocument.validate!(document)
    end
    document = native.merge("fretConvention" => "fifth-string-neck")
    document["measures"][0]["beats"][0]["notes"] = [ { "string" => 5, "fret" => 5 } ]
    rejects(document, "a fretted 5th-string note is at fret 6 or higher")
  end

  test "validates imported metadata and supported provenance" do
    %w[musicxml tef pdf gp].each { |format| assert ScoreDocument.validate!(imported.merge("sourceFormat" => format)) }
    rejects(imported.merge("kind" => "midi"), "unsupported imported score document")
    rejects(imported.merge("title" => nil), "invalid title")
    [ nil, 42, " ", "x" * 161 ].each { |filename| rejects(imported.merge("sourceName" => filename), "invalid imported filename") }
    rejects(imported.merge("sourceFormat" => "midi"), "unsupported imported score format")
  end

  test "rejects invalid unsafe oversized and wrongly rooted MusicXML" do
    [ nil, "<html/>", "<score-partwise>", "<!--<score-partwise>-->", '<!ENTITY unsafe "x"><score-partwise/>',
      "<score-partwise>#{'x' * ScoreDocument::MAX_SOURCE_BYTES}</score-partwise>" ].each do |source|
      rejects(imported.merge("source" => source), "invalid MusicXML source")
    end
    rejects(imported.merge("source" => "<wrapper><score-partwise></score-partwise></wrapper>"), "invalid MusicXML root")
  end

  test "bounds imported warnings by type count and length" do
    [ nil, "warning", Array.new(21, "warning"), [ 42 ], [ "x" * 501 ] ].each do |warnings|
      rejects(imported.merge("warnings" => warnings), "invalid import warnings")
    end
    assert ScoreDocument.validate!(imported.merge("warnings" => Array.new(20, "x" * 500)))
  end
end
