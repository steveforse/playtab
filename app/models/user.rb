class User < ApplicationRecord
  # The appearance settings Playtab offers, as stored in `preferences`.
  APPEARANCE_FACES = %w[arimo atkinson fira-sans lato open-sansgentium tinos eb-garamond libre-caslon alegreya lora josefin-sans space-grotesk share-tech-mono edwin academico].freeze
  APPEARANCE_COLOR_MODES = %w[light dark system].freeze
  APPEARANCE_KEYS = %w[scoreFace scoreScale colorMode].freeze

  has_secure_password
  has_many :sessions, dependent: :destroy
  has_many :songs, dependent: :destroy

  normalizes :email_address, with: ->(e) { e.strip.downcase }

  validates :email_address, presence: true, length: { maximum: 320 }, uniqueness: true
  validate :preferences_are_appearance_settings

  private
    def preferences_are_appearance_settings
      return errors.add(:preferences, "must be an object") unless preferences.is_a?(Hash)

      unknown = preferences.keys - APPEARANCE_KEYS
      errors.add(:preferences, "includes settings Playtab does not offer: #{unknown.join(", ")}") if unknown.any?
      errors.add(:preferences, "names a score typeface Playtab does not offer") if preferences["scoreFace"] && !APPEARANCE_FACES.include?(preferences["scoreFace"])
      errors.add(:preferences, "names a colour mode Playtab does not offer") if preferences["colorMode"] && !APPEARANCE_COLOR_MODES.include?(preferences["colorMode"])
      scale = preferences["scoreScale"]
      errors.add(:preferences, "sets the score text size outside 70% to 150%") if scale && !(scale.is_a?(Numeric) && scale >= 0.7 && scale <= 1.5)
    end
end
