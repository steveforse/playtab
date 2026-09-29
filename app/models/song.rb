class Song < ApplicationRecord
  belongs_to :user

  validates :title, presence: true, length: { maximum: 160 }
  validates :source_text, length: { maximum: 100_000 }, allow_nil: true
  validate :valid_score
  before_save { self.instruments = Song.instruments_for(score) }

  # The parts a song holds, for the library: an imported score's MusicXML
  # part names (a band arrangement lists every instrument); a native score
  # is a banjo tab.
  def self.instruments_for(score)
    return [ "Banjo" ] unless score.is_a?(Hash) && score["version"] == 2

    names = score["source"].to_s.scan(%r{<score-part\b[^>]*>\s*<part-name\b[^>]*>([^<]*)</part-name>}).flatten
    names.map { |name| CGI.unescapeHTML(name).strip }.reject(&:empty?).first(20)
  end

  private

  def valid_score
    ScoreDocument.validate!(score)
  rescue ScoreDocument::Invalid => e
    errors.add(:score, e.message)
  end
end
