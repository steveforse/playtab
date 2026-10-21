require "test_helper"

class AccountTest < ActionDispatch::IntegrationTest
  test "an empty settings object leaves the stored settings as they are" do
    sign_in_as(users(:one))
    users(:one).update!(preferences: { "colorMode" => "dark" })
    patch api_account_url, params: { preferences: {} }, as: :json
    assert_response :success
    assert_equal({ "colorMode" => "dark" }, response.parsed_body["preferences"])
    assert_equal({ "colorMode" => "dark" }, users(:one).reload.preferences)
  end

  test "the endpoint asks an anonymous visitor to sign in" do
    get api_account_url, as: :json
    assert_response :unauthorized
    assert_equal "Authentication required.", response.parsed_body["error"]

    patch api_account_url, params: { preferences: { colorMode: "dark" } }, as: :json
    assert_response :unauthorized
  end

  test "the account reports its stored settings" do
    sign_in_as(users(:one))
    users(:one).update!(preferences: { "colorMode" => "dark" })
    get api_account_url, as: :json
    assert_response :success
    assert_equal({ "colorMode" => "dark" }, response.parsed_body["preferences"])
  end

  test "the settings a browser sends are stored on its own account" do
    sign_in_as(users(:one))
    users(:two).update!(preferences: { "colorMode" => "light" })

    patch api_account_url, params: { preferences: { "colorMode" => "dark" } }, as: :json
    assert_response :success
    # The endpoint takes no id, so the request cannot name another account.
    assert_equal({ "colorMode" => "dark" }, response.parsed_body["preferences"])
    assert_equal({ "colorMode" => "dark" }, users(:one).reload.preferences)
    assert_equal({ "colorMode" => "light" }, users(:two).reload.preferences)
  end

  test "a setting Playtab does not offer is refused and nothing is stored" do
    sign_in_as(users(:one))
    users(:one).update!(preferences: { "colorMode" => "light" })

    patch api_account_url, params: { preferences: { "colorMode" => "sepia" } }, as: :json
    assert_response :unprocessable_entity
    assert_equal "Preferences names a colour mode Playtab does not offer", response.parsed_body["error"]
    assert_equal({ "colorMode" => "light" }, users(:one).reload.preferences)

    # Typeface and text size belong to each score, not to the account.
    patch api_account_url, params: { preferences: { "scoreFace" => "edwin" } }, as: :json
    assert_response :unprocessable_entity
    assert_equal "Preferences includes settings Playtab does not offer: scoreFace", response.parsed_body["error"]

    patch api_account_url, params: { preferences: { "theme" => "midnight" } }, as: :json
    assert_response :unprocessable_entity
    assert_equal "Preferences includes settings Playtab does not offer: theme", response.parsed_body["error"]

    patch api_account_url, params: { preferences: "edwin" }, as: :json
    assert_response :unprocessable_entity
    assert_equal "Preferences must be an object.", response.parsed_body["error"]
  end

  test "a setting the browser sends is stored when it is the only one" do
    sign_in_as(users(:one))
    patch api_account_url, params: { preferences: { "colorMode" => "system" } }, as: :json
    assert_response :success
    assert_equal({ "colorMode" => "system" }, users(:one).reload.preferences)
  end
end
