class User < ApplicationRecord
  # The score typefaces Playtab offers. A score keeps its own choice in its
  # display settings (see ScoreDocument); `preferences` holds the app's colour mode.
  APPEARANCE_FACES =%w[arimo atkinson fira-sans lato open-sans gentium tinos eb-garamond libre-caslon alegreya lora josefin-sans space-grotesk share-tech-mono edwin academico].freeze
  APPEARANCE_COLOR_MODES = %w[light dark system].freeze
  APPEARANCE_KEYS = %w[colorMode].freeze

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
      errors.add(:preferences, "names a colour mode Playtab does not offer") if preferences["colorMode"] && !APPEARANCE_COLOR_MODES.include?(preferences["colorMode"])
    end
end
