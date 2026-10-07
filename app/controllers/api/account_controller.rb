module Api
  class AccountController < ApplicationController
    def show
      render json: { preferences: current_user.preferences }
    end

    # The signed-in account only: the endpoint takes no id, so a request can
    # never reach another account's row.
    def update
      preferences = params[:preferences]
      unless preferences.is_a?(ActionController::Parameters) || preferences.is_a?(Hash)
        return render json: { error: "Preferences must be an object." }, status: :unprocessable_entity
      end

      account = current_user
      account.preferences = preferences.is_a?(ActionController::Parameters) ? preferences.to_unsafe_h : preferences
      if account.save
        render json: { preferences: account.preferences }
      else
        render json: { error: account.errors.full_messages.join(". ") }, status: :unprocessable_entity
      end
    end
  end
end
