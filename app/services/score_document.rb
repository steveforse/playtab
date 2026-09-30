# Version 1 is the bounded native score. Version 2 stores the validated source
# MusicXML for an imported preview so its richer alphaTab model can be rebuilt.
# Keep in sync with app/frontend/music/score.ts and contract fixtures.
class ScoreDocument
  class Invalid < StandardError; end

  # A whole band arrangement (every TablEdit instrument as a part) runs to a
  # few MB of MusicXML; keep in sync with MAX_MUSICXML_BYTES in score.ts.
  MAX_SOURCE_BYTES = 8_000_000
  # A request carries the source plus its JSON wrapping.
  MAX_REQUEST_BYTES = 10_000_000
  # Keep in sync with MAX_MEASURES in score.ts.
  MAX_MEASURES = 512
  FRET_CONVENTIONS = %w[relative-to-string-nut fifth-string-neck].freeze

  def self.validate!(score)
    fail_with("must be an object") unless score.is_a?(Hash)
    return validate_imported!(score) if score["version"] == 2
    fail_with("unsupported version") unless score["version"] == 1
    fail_with("invalid title") unless score["title"].is_a?(String) && score["title"].strip.length.between?(1, 160)
    fail_with("tempo must be 30–240") unless score["tempo"].is_a?(Integer) && score["tempo"].between?(30, 240)
    fail_with("only open G tuning is supported") unless score["tuning"] == [ 62, 59, 55, 50, 67 ]
    # A fretted 5th-string note is numbered from that string's own nut, or
    # (fifth-string-neck, as Playtab shows it) at its neck fret, 6 or higher.
    fail_with("invalid fifth-string convention") unless FRET_CONVENTIONS.include?(score["fretConvention"])
    neck = score["fretConvention"] == "fifth-string-neck"
    measures = score["measures"]
    fail_with("must have 1–#{MAX_MEASURES} measures") unless measures.is_a?(Array) && measures.length.between?(1, MAX_MEASURES)
    measures.each do |measure|
      fail_with("invalid measure") unless measure.is_a?(Hash) && measure["beats"].is_a?(Array)
      beats = measure["beats"]
      fail_with("invalid beat count") unless [ 4, 8, 16 ].include?(beats.length)
      beats.each do |beat|
        fail_with("invalid beat duration") unless beat.is_a?(Hash) && beat["duration"] == beats.length
        notes = beat["notes"]
        fail_with("invalid notes") unless notes.is_a?(Array) && notes.length <= 5
        strings = notes.map do |note|
          fail_with("invalid note") unless note.is_a?(Hash) && note["string"].is_a?(Integer) && note["string"].between?(1, 5) && note["fret"].is_a?(Integer) && note["fret"].between?(0, 22)
          fail_with("a fretted 5th-string note is at fret 6 or higher") if neck && note["string"] == 5 && note["fret"].between?(1, 5)
          note["string"]
        end
        fail_with("duplicate string in chord") unless strings.uniq == strings
      end
    end
    true
  end

  def self.validate_imported!(document)
    fail_with("unsupported imported score document") unless document["kind"] == "musicxml"
    fail_with("invalid title") unless document["title"].is_a?(String) && document["title"].strip.length.between?(1, 160)
    fail_with("invalid imported filename") unless document["sourceName"].is_a?(String) && document["sourceName"].strip.length.between?(1, 160)
    fail_with("unsupported imported score format") unless %w[musicxml tef pdf].include?(document["sourceFormat"])
    source = document["source"]
    fail_with("invalid MusicXML source") unless source.is_a?(String) && source.bytesize <= MAX_SOURCE_BYTES && source.match?(%r{<score-partwise(?:\s|>)}) && !source.match?(/<!ENTITY/i)
    begin
      xml = Nokogiri::XML::Document.parse(source) { |config| config.strict.nonet }
      fail_with("invalid MusicXML root") unless xml.root&.name == "score-partwise"
    rescue Nokogiri::XML::SyntaxError
      fail_with("invalid MusicXML source")
    end
    warnings = document["warnings"]
    fail_with("invalid import warnings") unless warnings.is_a?(Array) && warnings.length <= 20 && warnings.all? { |warning| warning.is_a?(String) && warning.length <= 500 }
    true
  end

  def self.fail_with(message)
    raise Invalid, message
  end
end
