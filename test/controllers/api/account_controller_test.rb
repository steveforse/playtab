require "test_helper"

class Api::AccountControllerTest < ActionDispatch::IntegrationTest
  setup do
    @user = users(:one)
    @user.update!(preferences: { "colorMode" => "dark", "toolbox" => { "tab" => { "hidden" => [ "Text" ] } } })
    sign_in_as(@user)
  end

  test "a colour-mode write keeps the stored toolbox" do
    patch api_account_path, params: { preferences: { colorMode: "light" } }, as: :json

    assert_response :success
    assert_equal({ "colorMode" => "light", "toolbox" => { "tab" => { "hidden" => [ "Text" ] } } }, @user.reload.preferences)
  end

  test "a toolbox write keeps the stored colour mode" do
    patch api_account_path, params: { preferences: { toolbox: { notation: { order: [ "Rhythm" ] } } } }, as: :json

    assert_response :success
    assert_equal({ "colorMode" => "dark", "toolbox" => { "notation" => { "order" => [ "Rhythm" ] } } }, @user.reload.preferences)
  end

  test "a key sent as null is removed" do
    patch api_account_path, params: { preferences: { toolbox: nil } }, as: :json

    assert_response :success
    assert_equal({ "colorMode" => "dark" }, @user.reload.preferences)
    assert_equal({ "preferences" => { "colorMode" => "dark" } }, response.parsed_body)
  end

  test "an invalid toolbox is refused and the stored choices stay" do
    patch api_account_path, params: { preferences: { toolbox: { tab: { hidden: "Text" } } } }, as: :json

    assert_response :unprocessable_entity
    assert_match "toolbox.tab.hidden must be a list", response.parsed_body["error"]
    assert_equal({ "colorMode" => "dark", "toolbox" => { "tab" => { "hidden" => [ "Text" ] } } }, @user.reload.preferences)
  end

  test "a request that is not an object is refused" do
    patch api_account_path, params: { preferences: "dark" }, as: :json

    assert_response :unprocessable_entity
    assert_equal({ "error" => "Preferences must be an object." }, response.parsed_body)
  end

  test "show returns the stored preferences" do
    get api_account_path

    assert_response :success
    assert_equal @user.preferences, response.parsed_body["preferences"]
  end
end
