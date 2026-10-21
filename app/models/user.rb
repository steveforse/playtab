class User < ApplicationRecord
  # The score typefaces Playtab offers. A score keeps its own choice in its
  # display settings (see ScoreDocument); `preferences` holds the app's colour mode
  # and the editing toolbox's customisation (see toolboxPreferences.ts).
  APPEARANCE_FACES =%w[arimo atkinson fira-sans lato open-sans gentium tinos eb-garamond libre-caslon alegreya lora josefin-sans space-grotesk share-tech-mono edwin academico].freeze
  APPEARANCE_COLOR_MODES = %w[light dark system].freeze
  APPEARANCE_KEYS = %w[colorMode].freeze
  # Keep in sync with toolboxPreferences.ts: a surface's order, hidden groups and favourites.
  TOOLBOX_SURFACES = %w[notation tab].freeze
  TOOLBOX_KEYS = %w[order hidden favourites].freeze
  TOOLBOX_LIST_LIMIT = 200
  TOOLBOX_NAME_LIMIT = 100

  has_secure_password
  has_many :sessions, dependent: :destroy
  has_many :songs, dependent: :destroy

  normalizes :email_address, with: ->(e) { e.strip.downcase }

  validates :email_address, presence: true, length: { maximum: 320 }, uniqueness: true
  validate :preferences_are_appearance_settings

  private
    def preferences_are_appearance_settings
      return errors.add(:preferences, "must be an object") unless preferences.is_a?(Hash)

      unknown = preferences.keys - APPEARANCE_KEYS - [ "toolbox" ]
      errors.add(:preferences, "includes settings Playtab does not offer: #{unknown.join(", ")}") if unknown.any?
      errors.add(:preferences, "names a colour mode Playtab does not offer") if preferences["colorMode"] && !APPEARANCE_COLOR_MODES.include?(preferences["colorMode"])
      toolbox_is_valid if preferences.key?("toolbox") && !preferences["toolbox"].nil?
    end

    def toolbox_is_valid
      toolbox = preferences["toolbox"]
      return errors.add(:preferences, "toolbox must be an object") unless toolbox.is_a?(Hash)

      unknown = toolbox.keys - TOOLBOX_SURFACES
      errors.add(:preferences, "toolbox includes surfaces Playtab does not offer: #{unknown.join(", ")}") if unknown.any?
      toolbox.each do |surface, choices|
        next errors.add(:preferences, "toolbox.#{surface} must be an object") unless choices.is_a?(Hash)

        unknown_keys = choices.keys - TOOLBOX_KEYS
        errors.add(:preferences, "toolbox.#{surface} includes settings Playtab does not offer: #{unknown_keys.join(", ")}") if unknown_keys.any?
        choices.each do |key, names|
          valid = names.is_a?(Array) && names.size <= TOOLBOX_LIST_LIMIT &&
            names.all? { |name| name.is_a?(String) && name.length <= TOOLBOX_NAME_LIMIT }
          errors.add(:preferences, "toolbox.#{surface}.#{key} must be a list of at most #{TOOLBOX_LIST_LIMIT} names of at most #{TOOLBOX_NAME_LIMIT} characters") if TOOLBOX_KEYS.include?(key) && !valid
        end
      end
    end
end
