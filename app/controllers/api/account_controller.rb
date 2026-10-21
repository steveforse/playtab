module Api
  class AccountController < ApplicationController
    def show
      render json: { preferences: current_user.preferences }
    end

    # The signed-in account only: the endpoint takes no id, so a request can
    # never reach another account's row.
    def update
      preferences = params[:preferences]
      # Rails wraps nested request objects in Parameters when they are read.
      unless preferences.is_a?(ActionController::Parameters)
        return render json: { error: "Preferences must be an object." }, status: :unprocessable_entity
      end

      # The request's keys are merged into the stored ones, so a colour-mode write
      # leaves the toolbox alone and the reverse; a key sent as null is removed.
      account = current_user
      account.preferences = (account.preferences || {}).merge(preferences.to_unsafe_h).compact
      if account.save
        render json: { preferences: account.preferences }
      else
        render json: { error: account.errors.full_messages.join(". ") }, status: :unprocessable_entity
      end
    end
  end
end
