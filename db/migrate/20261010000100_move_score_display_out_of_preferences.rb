# The score typeface and text size belong to each score now (its `display`
# settings), not to the user, so drop them from the stored preferences.
class MoveScoreDisplayOutOfPreferences < ActiveRecord::Migration[8.1]
  def up
    execute <<~SQL
      UPDATE users
      SET preferences = preferences - 'scoreFace' - 'scoreScale'
      WHERE preferences ?| array['scoreFace', 'scoreScale']
    SQL
  end

  def down
    # The removed values are not restored; a user chooses them again.
  end
end
