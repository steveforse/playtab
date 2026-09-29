class AddInstrumentsToSongs < ActiveRecord::Migration[8.1]
  def up
    add_column :songs, :instruments, :string, array: true, default: [], null: false
    Song.reset_column_information
    Song.find_each { |song| song.update_columns(instruments: Song.instruments_for(song.score)) }
  end

  def down
    remove_column :songs, :instruments
  end
end
