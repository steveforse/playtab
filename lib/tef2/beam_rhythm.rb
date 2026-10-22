# frozen_string_literal: true

module Tef2
  # Beam-based rhythm for one 4/4 measure, shared by the text route (TablEdit
  # exports) and the vector route (Guitar Pro exports). A note with no beam is
  # a quarter, one beam an eighth, two beams a sixteenth; the caller supplies
  # each event's beam_count (nil when no stem was found).
  module BeamRhythm
    QUARTER_TICKS = 256

    private

    # full_measure: true returns positions only when the durations fill the
    # measure, so a caller can fall back to another rhythm source otherwise.
    def beam_rhythm_positions(left, right, events, measure_ticks, full_measure: false)
      return if events.empty?

      # A missing beam is a quarter note in the tablature PDFs produced by
      # TablEdit. Keeping these events in the beam pass is important: mixed
      # quarter/eighth measures cannot be recovered from horizontal spacing
      # alone, especially when a pickup starts late in the measure.
      quarter_ticks = QUARTER_TICKS
      durations = events.map { |event| quarter_ticks / (2**event[:beam_count].to_i) }
      total = durations.sum
      if total > measure_ticks
        # A missed beam line makes the detected count a lower bound, so the
        # quarter-note assumption can overfill the measure. Recover the true
        # counts when exactly one assignment of extra beams fills it.
        return if (durations = exact_beam_durations(left, right, events, quarter_ticks, measure_ticks)).nil?
        total = durations.sum
      end

      # A shared beam can cross a quarter-note boundary. If the printed gaps
      # show that boundary, use the spacing fallback instead of treating every
      # event as the same duration. A complete beam-derived measure is already
      # rhythmically accounted for, so preserve its explicit beam pattern.
      gaps = events.each_cons(2).map { |first, second| second[:x] - first[:x] }
      return if total < measure_ticks && gaps.length >= 2 && gaps.min.positive? && gaps.max.fdiv(gaps.min) >= 1.4

      leading = events.first[:x] - left > (right - left) * 0.35 ? measure_ticks - total : 0
      return if full_measure && leading + total != measure_ticks
      # total is bounded above; a late start uses exactly the remaining ticks.
      positions = []
      cursor = leading
      durations.each do |duration|
        positions << cursor
        cursor += duration
      end
      positions
    end

    # TablEdit's horizontal spacing is not perfectly linear. When a measure
    # starts at the barline, the local gaps still preserve the rhythm pattern:
    # a gap twice the smallest printed gap represents two grid steps. This
    # handles compact endings where a global fit can move one onset by a step.
    # A missed beam line makes a detected count a lower bound. When the
    # quarter-note default overfills the measure, search the assignments of
    # extra beams that exactly fill it. If several do, the printed onsets are
    # proportional to the preceding duration, so keep the assignment whose
    # duration pattern best matches the measured x gaps.
    def exact_beam_durations(left, right, events, quarter_ticks, measure_ticks)
      candidates = events.map do |event|
        count = event[:beam_count].to_i
        count == 2 ? [ 2 ] : (count == 1 ? [ 1, 2 ] : [ 0, 1, 2 ])
      end
      # With no detected beam there is no evidence to rank the assignments,
      # so leave the measure to the spacing pass.
      return if events.all? { |event| event[:beam_count].nil? }

      # Count the assignments before building them: 21 events with three
      # beam counts each is 3**21 lists to build only to reject them.
      return if candidates.reduce(1) { |size, candidate| size * candidate.length } > 512

      assignments = candidates.reduce([ [] ]) do |acc, candidate|
        acc.flat_map { |partial| candidate.map { |count| partial + [ count ] } }
      end

      leading_offset = events.first[:x] - left > (right - left) * 0.35
      solutions = assignments.filter_map do |counts|
        durations = counts.map { |count| quarter_ticks / (2**count) }
        total = durations.sum
        next if total > measure_ticks

        leading = leading_offset ? measure_ticks - total : 0
        next unless leading + total == measure_ticks

        [ durations, gap_pattern_error(durations, events) ]
      end
      return if solutions.empty?

      best_error = solutions.min_by { |solution| solution[1] }[1]
      winners = solutions.select { |solution| solution[1] == best_error }
      return unless winners.length == 1

      winners.first[0]
    end

    # Onsets are printed at horizontal positions proportional to the time
    # since the previous onset, i.e. to the preceding note's duration. A good
    # duration assignment has x gaps that scale linearly to those durations.
    def gap_pattern_error(durations, events)
      gaps = events.each_cons(2).map { |first, second| second[:x] - first[:x] }
      predicted = durations[0..-2]
      return 0.0 if gaps.length != predicted.length || predicted.empty?

      scale = gaps.sum / predicted.sum.to_f
      gaps.each_index.sum { |i| (gaps[i] - predicted[i] * scale)**2 }
    end
  end
end
