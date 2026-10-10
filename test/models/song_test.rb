require "test_helper"

class SongTest < ActiveSupport::TestCase
  def score
    { "version" => 1, "title" => "Test roll", "tempo" => 96,
      "tuning" => [ 62, 59, 55, 50, 67 ], "fretConvention" => "relative-to-string-nut",
      "measures" => [ { "beats" => Array.new(8) { { "duration" => 8, "notes" => [ { "string" => 5, "fret" => 0 } ] } } } ] }
  end

  def imported_score
    { "version" => 2, "kind" => "musicxml", "title" => "Minor tune", "sourceName" => "minor.musicxml",
      "sourceFormat" => "musicxml", "source" => '<score-partwise version="4.0"></score-partwise>', "warnings" => [] }
  end

  test "persists a validated document and its source" do
    song = Song.create!(user: users(:one), title: "Test roll", score: score, source_text: "original")
    assert_equal score, song.reload.score
    assert_equal "original", song.source_text
  end

  test "keeps a score's own typeface and text size with the score" do
    display = { "scoreFace" => "lora", "scoreScale" => 1.25 }
    song = Song.create!(user: users(:one), title: "Test roll", score: score.merge("display" => display))
    assert_equal display, song.reload.score["display"]
    assert_equal display, Song.create!(user: users(:one), title: "Minor tune", score: imported_score.merge("display" => display)).reload.score["display"]
  end

  test "knows a long-neck banjo from the 5th string's start recorded in its MusicXML" do
    field = ->(fret) { %(<identification><miscellaneous><miscellaneous-field name="playtab-fifth-string-nut">#{fret}</miscellaneous-field></miscellaneous></identification>) }
    with = ->(fret) { imported_score.merge("source" => imported_score["source"].sub("<score-partwise version=\"4.0\">", "<score-partwise version=\"4.0\">#{field.(fret)}")) }

    assert ScoreDocument.long_neck?(with.(8))
    assert_not ScoreDocument.long_neck?(with.(5))
    assert_not ScoreDocument.long_neck?(imported_score)
    assert_not ScoreDocument.long_neck?(score)
    assert Song.new(user: users(:one), title: "Long neck", score: with.(8)).valid?
  end

  test "refuses a display setting Playtab does not offer" do
    assert_not Song.new(title: "Invalid", score: score.merge("display" => { "scoreFace" => "comic-sans", "scoreScale" => 1 })).valid?
    assert_not Song.new(title: "Invalid", score: score.merge("display" => { "scoreFace" => "lora", "scoreScale" => 3 })).valid?
    assert_not Song.new(title: "Invalid", score: score.merge("display" => { "scoreFace" => "lora" })).valid?
    assert_not Song.new(title: "Invalid", score: score.merge("display" => "lora")).valid?
  end

  test "rejects incorrect tuning and malformed documents" do
    invalid = score.merge("tuning" => [ 64, 59, 55, 50, 67 ])
    assert_not Song.new(title: "Invalid", score: invalid).valid?
    assert_not Song.new(title: "Invalid", score: score.merge("measures" => [ nil ])).valid?
    assert_not Song.new(title: "Invalid", score: nil).valid?
  end

  test "accepts 5th-string frets at their neck fret, as Playtab numbers them" do
    neck = score.merge("fretConvention" => "fifth-string-neck")
    neck["measures"][0]["beats"][0]["notes"] = [ { "string" => 5, "fret" => 7 } ]
    assert Song.new(user: users(:one), title: "Neck", score: neck).valid?
    neck["measures"][0]["beats"][0]["notes"] = [ { "string" => 5, "fret" => 3 } ]
    assert_not Song.new(user: users(:one), title: "Neck", score: neck).valid?
    assert_not Song.new(user: users(:one), title: "Other", score: score.merge("fretConvention" => "absolute")).valid?
  end

  test "persists an imported MusicXML document" do
    song = Song.create!(user: users(:one), title: imported_score["title"], score: imported_score)
    assert_equal imported_score, song.reload.score
  end

  test "rejects unsafe imported MusicXML documents" do
    assert_not Song.new(title: "Invalid", score: imported_score.merge("source" => '<!ENTITY unsafe "x"><score-partwise/>')).valid?
    assert_not Song.new(title: "Invalid", score: imported_score.merge("source" => "<score-partwise>")).valid?
    assert_not Song.new(title: "Invalid", score: imported_score.merge("sourceFormat" => "pdf")).valid?
  end
end
