# frozen_string_literal: true

module Tef2
  # Beam-based rhythm for one 4/4 measure, shared by the text route (TablEdit
  # exports) and the vector route (Guitar Pro exports). A note with no beam is
  # a quarter, one beam an eighth, two beams a sixteenth; the caller supplies
  # each event's beam_count (nil when no stem was found).
  #
  # A bar with some known and some unknown (nil) counts keeps every known
  # duration and infers only the unknown ones: they must fill the time left by
  # the known onsets, and the x gaps choose among the assignments that do. A
  # bar with nothing known, or one whose unknown counts cannot be placed,
  # falls back as before (see beam_rhythm_positions).
  module BeamRhythm
    QUARTER_TICKS = 256
    # Most assignments of unknown counts that inferred_beam_durations ranks.
    INFERRED_BEAM_ASSIGNMENTS = 4096

    private

    # full_measure: true returns positions only when the durations fill the
    # measure, so a caller can fall back to another rhythm source otherwise.
    def beam_rhythm_positions(left, right, events, measure_ticks, full_measure: false)
      return if events.empty?

      if mixed_beam_counts?(events) && !late_start?(left, right, events)
        known_ticks = known_beam_ticks(events)
        if known_ticks < measure_ticks
          durations = inferred_beam_durations(events, measure_ticks)
          return positions_from_durations(durations) if durations
        end
      end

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

    # Some events have a detected beam count and some do not (nil).
    def mixed_beam_counts?(events)
      events.any? { |event| event[:beam_count].nil? } && events.any? { |event| !event[:beam_count].nil? }
    end

    # Beams never start a bar late; a late first note keeps the leading-rest
    # rule of the all-counts path.
    def late_start?(left, right, events)
      events.first[:x] - left > (right - left) * 0.35
    end

    def known_beam_ticks(events)
      events.sum { |event| event[:beam_count].nil? ? 0 : QUARTER_TICKS / (2**event[:beam_count]) }
    end

    # Durations for every event of a bar with some counts unknown. Known
    # counts are fixed; each unknown one is a quarter, eighth or sixteenth
    # (count 0, 1, 2). The assignments that fill the measure are ranked by the
    # x-gap pattern, and only a unique best one is used. Returns nil when there
    # is none, or when it is not unique (symmetric gaps), so the bar is spaced.
    def inferred_beam_durations(events, measure_ticks)
      candidates = events.map { |event| event[:beam_count].nil? ? [ 0, 1, 2 ] : [ event[:beam_count] ] }
      return if candidates.reduce(1) { |size, choices| size * choices.length } > INFERRED_BEAM_ASSIGNMENTS

      assignments = candidates.reduce([ [] ]) do |acc, choices|
        acc.flat_map { |partial| choices.map { |count| partial + [ count ] } }
      end
      solutions = assignments.filter_map do |counts|
        durations = counts.map { |count| QUARTER_TICKS / (2**count) }
        next unless durations.sum == measure_ticks

        [ durations, gap_pattern_error(durations, events) ]
      end
      return if solutions.empty?

      best_error = solutions.min_by(&:last).last
      winners = solutions.select { |solution| solution.last == best_error }
      winners.length == 1 ? winners.first.first : nil
    end

    # When the assignments cannot be ranked, the unknown events share the time
    # the known onsets leave, in proportion to the x gap after each of them
    # (an onset is printed in proportion to the duration before it). Shares
    # are on the sixteenth grid; the last unknown event takes the remainder.
    def proportional_beam_durations(events, measure_ticks)
      durations = events.map { |event| event[:beam_count].nil? ? nil : QUARTER_TICKS / (2**event[:beam_count]) }
      unknown = durations.each_index.select { |index| durations[index].nil? }
      remaining = measure_ticks - durations.compact.sum
      return if remaining <= 0 || unknown.empty?

      gaps = events.each_cons(2).map { |first, second| second[:x] - first[:x] }
      mean_gap = gaps.sum.fdiv(gaps.length)
      weights = unknown.map { |index| index < gaps.length ? gaps[index] : mean_gap }
      return unless weights.all?(&:positive?)

      grid = QUARTER_TICKS / 8
      shares = weights.map { |weight| ((weight / weights.sum) * remaining / grid).round * grid }
      shares[-1] += remaining - shares.sum
      return if shares.any? { |share| share < grid }

      unknown.zip(shares) { |index, share| durations[index] = share }
      durations
    end

    def positions_from_durations(durations)
      cursor = 0
      durations.map do |duration|
        position = cursor
        cursor += duration
        position
      end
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
