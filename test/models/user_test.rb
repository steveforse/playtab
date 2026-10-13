require "test_helper"

class UserTest < ActiveSupport::TestCase
  test "rejects non-object preferences and per-score typeface settings on an account" do
    user = users(:one)
    user.preferences = []
    assert_not user.valid?
    assert_includes user.errors[:preferences], "must be an object"
    user.preferences = { "scoreFace" => "unsupported" }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "includes settings Playtab does not offer: scoreFace"
  end

  test "downcases and strips email_address" do
    user = User.new(email_address: " DOWNCASED@EXAMPLE.COM ")
    assert_equal("downcased@example.com", user.email_address)
  end
end
