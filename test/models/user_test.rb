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

  test "accepts the toolbox customisation for each surface and rejects anything else in it" do
    user = users(:one)
    user.preferences = { "toolbox" => { "notation" => { "order" => [ "Rhythm" ], "hidden" => [ "Text" ], "favourites" => [ "mark-staccato" ] }, "tab" => {} } }
    assert user.valid?

    user.preferences = { "toolbox" => nil }
    assert user.valid?

    user.preferences = { "toolbox" => [] }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "toolbox must be an object"

    user.preferences = { "toolbox" => { "piano" => {} } }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "toolbox includes surfaces Playtab does not offer: piano"

    user.preferences = { "toolbox" => { "tab" => [] } }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "toolbox.tab must be an object"

    user.preferences = { "toolbox" => { "tab" => { "colour" => [] } } }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "toolbox.tab includes settings Playtab does not offer: colour"
  end

  test "requires each toolbox list to be an array of short names, at most 200" do
    user = users(:one)
    limit = "must be a list of at most 200 names of at most 100 characters"

    user.preferences = { "toolbox" => { "tab" => { "hidden" => "Text" } } }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "toolbox.tab.hidden #{limit}"

    user.preferences = { "toolbox" => { "tab" => { "favourites" => [ 1 ] } } }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "toolbox.tab.favourites #{limit}"

    user.preferences = { "toolbox" => { "tab" => { "order" => [ "x" * 101 ] } } }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "toolbox.tab.order #{limit}"

    user.preferences = { "toolbox" => { "tab" => { "order" => [ "x" * 100 ] * 200 } } }
    assert user.valid?

    user.preferences = { "toolbox" => { "tab" => { "order" => [ "x" ] * 201 } } }
    assert_not user.valid?
    assert_includes user.errors[:preferences], "toolbox.tab.order #{limit}"
  end

  test "downcases and strips email_address" do
    user = User.new(email_address: " DOWNCASED@EXAMPLE.COM ")
    assert_equal("downcased@example.com", user.email_address)
  end
end
