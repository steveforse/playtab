require "test_helper"

class Api::SongsControllerTest < ActiveSupport::TestCase
  test "a database race during save returns the same conflict as a stale revision" do
    controller = Api::SongsController.new
    song = Song.new
    response = nil
    controller.stub(:render, ->(options) { response = options }) do
      song.stub(:save, -> { raise ActiveRecord::StaleObjectError.new(song, "update") }) do
        controller.send(:save_song, song, :ok)
      end
    end
    assert_equal :conflict, response[:status]
    assert_equal "Changed in another tab. Reopen the score before saving.", response[:json][:error]
  end
end
