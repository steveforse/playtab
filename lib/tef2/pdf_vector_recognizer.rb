# frozen_string_literal: true

require "pdf/reader"
require "open3"
require "stringio"
require "zlib"
require "tempfile"
require "tmpdir"
require "tef2/beam_rhythm"
require "tef2/pdf_command"
require "tef2/pdf_recognizer"

module Tef2
  # Recognizes vector-drawing-only tab PDFs (for example Guitar Pro "tab page"
  # exports that draw every digit, staff line, and mark as Bezier paths and
  # carry no selectable text). It recovers the staff geometry, measure
  # boundaries, digit glyphs, chord symbols, technique marks, and ties from
  # the raw drawing data and produces the same score document that
  # PdfRecognizer produces for text-based PDFs.
  class PdfVectorRecognizer
    include BeamRhythm

    Error = PdfRecognizer::Error

    MAX_PDF_SIZE = 10_000_000
    MAX_PAGES = 64
    # Header OCR passes as [render DPI, tesseract page segmentation mode].
    # Petite-caps titles read better at 300 DPI with sparse-text segmentation
    # (psm 4); the 180 DPI block pass (psm 6) fills in what that pass misses.
    HEADER_PASSES = [ [ 300, 4 ], [ 180, 6 ] ].freeze
    DIGIT_WHITELIST = "0123456789"
    # Parentheses surround a ghost note; tesseract reads them with the digits.
    PAREN_WHITELIST = "0123456789()"
    CHORD_WHITELIST = "ABCDEFGm"
    # OCR often reads the dots of a web address with spaces around them.
    CAPO_LABEL = /\bca[a-z]o\b/i
    WEB_ADDRESS_PATTERN = /(?:https?:\/\/|\bwww\b|\.[[:space:]]*(?:com|org|net|io)\b)/i

    def self.recognize(data, filename: "")
      PdfCommand.within_deadline { new.recognize(data, filename: filename) }
    end

    def recognize(data, filename: "")
      raise Error, "PDF upload is empty or too large." unless data.is_a?(String) && data.bytesize.between?(1, MAX_PDF_SIZE)
      raise Error, "This file is not a PDF." unless data.start_with?("%PDF-")

      reader = read_pdf(data)
      raise Error, "PDF page count is outside the supported range." unless reader.page_count.between?(1, MAX_PAGES)
      receivers = reader.pages.map do |page|
        receiver = VectorPageReceiver.new
        receiver.page_size = page.attributes[:MediaBox] if page.respond_to?(:attributes)
        page.walk(receiver)
        receiver
      end

      systems = receivers.filter_map { |receiver| recover_staffs(receiver) }.flatten
      if systems.empty?
        raise Error, "No five-line tablature systems were found in the vector data. This PDF may be a scan or an unsupported layout."
      end

      build_score(receivers, systems, filename, data: data)
    rescue Error
      raise
    rescue StandardError => e
      raise Error, "Vector PDF recognition failed: #{e.message}", cause: e
    end

    private

    def read_pdf(data)
      PDF::Reader.new(StringIO.new(data))
    rescue StandardError => e
      raise Error, "This PDF could not be read safely.", cause: e
    end

    # --- staff and measure recovery -------------------------------------

    # Returns the page's five-line systems, each { top:, bottom:, lines:, x0:, x1: }.
    def recover_staffs(receiver)
      lines = horizontal_lines(receiver.segments).sort_by { |line| -line[:y] }

      systems = []
      current = []
      lines.each do |line|
        if current.empty? || current.last[:y] - line[:y] <= 20
          current << line
        else
          systems << current
          current = [ line ]
        end
      end
      systems << current

      systems.filter_map do |group|
        next unless group.length == 5

        {
          top: group.first[:y],
          bottom: group.last[:y],
          lines: group.map { |line| line[:y] },
          x0: group.map { |line| line[:x0] }.min,
          x1: group.map { |line| line[:x1] }.max
        }
      end
    end

    # Groups long horizontal segments into staff lines by y position.
    def horizontal_lines(segments)
      long = segments.select do |x1, y1, x2, y2|
        (y1 - y2).abs < 1.0 && (x2 - x1).abs >= 100
      end

      grouped = []
      long.each do |x1, y1, x2, y2|
        match = grouped.find { |line| (line[:y] - (y1 + y2) / 2.0).abs < 1.5 }
        if match
          match[:x0] = [ match[:x0], x1, x2 ].min
          match[:x1] = [ match[:x1], x1, x2 ].max
        else
          grouped << { y: (y1 + y2) / 2.0, x0: [ x1, x2 ].min, x1: [ x1, x2 ].max }
        end
      end
      grouped
    end

    # Groups full-staff-height vertical segments into barline boundaries.
    def barlines(receiver, system)
      verticals = receiver.segments.filter_map do |x1, y1, x2, y2|
        next unless (x1 - x2).abs < 1.0
        ylo, yhi = [ y1, y2 ].min, [ y1, y2 ].max
        next unless (yhi - ylo) >= 30 && yhi <= system[:top] + 8 && ylo >= system[:bottom] - 8

        (x1 + x2) / 2.0
      end

      grouped = []
      verticals.sort.each do |x|
        match = grouped.index { |edge| (edge - x).abs < 2.5 }
        match.nil? ? grouped << x : grouped[match] = x
      end
      # A double barline (for example the A|B boundary) draws two lines a
      # few points apart; collapse closely-spaced boundaries into one.
      collapsed = []
      grouped.each do |x|
        collapsed.pop if collapsed.last.is_a?(Numeric) && (x - collapsed.last) < 40
        collapsed << x
      end
      [ grouped, collapsed ]
    end

    # --- glyph capture ----------------------------------------------------

    # Captures the page's drawing subpaths (lines and cubic curves) in page
    # coordinates, plus straight segments and curve bounding boxes.
    class VectorPageReceiver < PDF::Reader::PageTextReceiver
      attr_reader :segments, :curve_boxes, :subpaths, :rectangles
      attr_accessor :page_size

      def initialize
        super
        @segments = []
        @curve_boxes = []
        @subpaths = []
        @rectangles = []
        @pending = nil
        @subpath = nil
      end

      def begin_new_subpath(x, y)
        point = state.ctm_transform_point(x, y)
        @pending = [ point.x, point.y ]
        @subpath = { start: [ point.x, point.y ], segments: [], raw: [ [ point.x, point.y ] ] }
      end

      def append_line(x, y)
        point = state.ctm_transform_point(x, y)
        if @pending
          x1, y1 = @pending
          @segments << [ x1, y1, point.x, point.y ]
        end
        if @subpath
          @subpath[:segments] << { kind: :line, x: point.x, y: point.y }
          @subpath[:raw] << [ point.x, point.y ]
        end
        @pending = nil
      end

      def append_curved_segment(x1, y1, x2, y2, x, y)
        record_curve_box(x1, y1, x2, y2, x, y)
        if @subpath
          points = [ [ x1, y1 ], [ x2, y2 ], [ x, y ] ].map { |px, py| state.ctm_transform_point(px, py) }
          @subpath[:segments] << {
            kind: :curve,
            c1x: points[0].x, c1y: points[0].y,
            c2x: points[1].x, c2y: points[1].y,
            x: points[2].x, y: points[2].y
          }
          @subpath[:raw] += points.map { |p| [ p.x, p.y ] }
        end
        @pending = nil
      end

      %i[append_curved_segment_initial_point_replicated
         append_curved_segment_final_point_replicated].each do |name|
        define_method(name) { |*args| append_curved_segment(*args) }
      end

      # Stems are filled rectangles ("re"), not paths, so they are kept apart
      # from the subpaths the glyph clustering reads.
      def append_rectangle(x, y, width, height)
        corner_a = state.ctm_transform_point(x, y)
        corner_b = state.ctm_transform_point(x + width, y + height)
        @rectangles << [ corner_a.x, corner_a.y, corner_b.x, corner_b.y ]
      end

      %i[close_subpath close_and_stroke_path stroke_path fill_path_with_nonzero
         fill_path_with_even_odd close_fill_stroke close_fill_stroke_with_even_odd
         fill_stroke fill_stroke_with_even_odd end_path].each do |name|
        define_method(name) { finish_path }
      end

      def method_missing(name, *args)
        state.public_send(name, *args) if state&.respond_to?(name)
      end

      def respond_to_missing?(_name, _include_private = false)
        true
      end

      private def record_curve_box(*pairs)
        points = pairs.each_slice(2).filter_map do |x, y|
          next unless x.is_a?(Numeric) && y.is_a?(Numeric)

          state.ctm_transform_point(x, y)
        end
        return if points.empty?

        xs = points.map(&:x)
        ys = points.map(&:y)
        @curve_boxes << {
          x: (xs.min + xs.max) / 2.0,
          y: (ys.min + ys.max) / 2.0,
          width: xs.max - xs.min,
          height: ys.max - ys.min
        }
      end

      private def finish_path
        return if @subpath.nil? || @subpath[:segments].empty?

        @subpaths << @subpath
        @subpath = nil
        @pending = nil
      end
    end

    # Flattens a subpath into an outline polyline of [x, y] pairs.
    def flatten_subpath(subpath)
      points = [ subpath[:start] ]
      cursor = subpath[:start]
      subpath[:segments].each do |segment|
        if segment[:kind] == :line
          points << [ segment[:x], segment[:y] ]
        else
          8.times do |step|
            t = (step + 1) / 8.0
            mt = 1 - t
            points << [
              mt**3 * cursor[0] + 3 * (mt**2) * t * segment[:c1x] + 3 * mt * t**2 * segment[:c2x] + t**3 * segment[:x],
              mt**3 * cursor[1] + 3 * (mt**2) * t * segment[:c1y] + 3 * mt * t**2 * segment[:c2y] + t**3 * segment[:y]
            ]
          end
        end
        cursor = [ segment[:x], segment[:y] ]
      end
      points
    end

    # Every system of a page clusters the same subpaths, so each subpath is
    # flattened once (kept by identity).
    def flattened_subpath(subpath)
      @flattened_subpaths ||= {}.compare_by_identity
      @flattened_subpaths.fetch(subpath) { @flattened_subpaths[subpath] = flatten_subpath(subpath) }
    end

    # Centroid-normalized signature of a polyline, so identical glyph paths
    # at different positions cluster together.
    def glyph_signature(points)
      xs = points.map { |p| p[0] }
      ys = points.map { |p| p[1] }
      cx = xs.sum / points.length
      cy = ys.sum / points.length
      points.map { |x, y| [ ((x - cx) * 4).round / 4.0, ((y - cy) * 4).round / 4.0 ] }.join(",")
    end

    # Groups candidate glyph subpaths into identical shapes. Returns
    # [shapes, instances]; shapes are outline polylines, instances are
    # { shape:, x:, y: } with the instance centroid.
    def cluster_glyphs(receiver, in_band)
      contours = receiver.subpaths.filter_map do |subpath|
        points = flattened_subpath(subpath)
        next if points.length < 4

        xs = points.map { |p| p[0] }
        ys = points.map { |p| p[1] }
        next unless points.all? { |px, py| in_band.call(px, py) }
        next unless (ys.max - ys.min).between?(4, 16) && (xs.max - xs.min).between?(2, 16)

        raw = subpath[:raw]
        { points: points, x: raw.sum { |px, _| px } / raw.length, y: raw.sum { |_, py| py } / raw.length }
      end

      # A digit like 0 or 8 is drawn as separate outer and inner contours.
      # Group contained contours under the outer contour of their glyph.
      # Boxes are computed once: contains and size tests read them directly.
      boxes = contours.map { |contour| bounding_box(contour[:points]) }
      # A container's box must cover the inner box within half a point, so only
      # contours that share a grid cell with it can be containers. Candidates
      # are tried in contour order, as before, so the first match is the same.
      grid = Hash.new { |cells, cell| cells[cell] = [] }
      boxes.each_with_index do |box, index|
        box_cells(box).each { |cell| grid[cell] << index }
      end
      groups = contours.map { |contour| [ contour ] }
      contours.each_with_index do |contour, index|
        candidates = box_cells(boxes[index]).flat_map { |cell| grid[cell] }.uniq.sort
        container_index = candidates.find do |other_index|
          next false if other_index == index
          next false unless box_contains?(boxes[other_index], boxes[index])

          # A genuine hole contour is well inside the outer contour; two
          # overlapping digits overlap but neither is a small fraction of
          # the other, so they must stay separate glyphs.
          ow, oh = box_dims(boxes[other_index])
          iw, ih = box_dims(boxes[index])
          iw <= 0.6 * ow && ih <= 0.6 * oh
        end
        if container_index
          container_group = groups[container_index]
          # Each contour is processed once. Strictly smaller hole dimensions
          # prevent cycles, so it has not been inserted in this container yet.
          container_group << contour
          groups[index] = container_group
        end
      end
      glyphs = groups.map { |group| group.max_by { |c| area_of(c[:points]) } }.uniq

      shapes = []
      signature_indexes = {}
      glyphs.each do |glyph|
        signature = glyph_signature(glyph[:points])
        index = signature_indexes[signature]
        if index.nil?
          group = groups.find { |member| member.include?(glyph) }
          shapes << group.map { |member| member[:points] }
          index = shapes.length - 1
          signature_indexes[signature] = index
        end
        glyph[:shape] = index
      end
      [ shapes, glyphs ]
    end

    # The grid cells (16 points square) a box touches, widened by the half
    # point that box_contains? allows.
    BOX_CELL = 16.0

    def box_cells(box)
      x0 = ((box[0] - 0.5) / BOX_CELL).floor
      x1 = ((box[1] + 0.5) / BOX_CELL).floor
      y0 = ((box[2] - 0.5) / BOX_CELL).floor
      y1 = ((box[3] + 0.5) / BOX_CELL).floor
      (x0..x1).flat_map { |x| (y0..y1).map { |y| [ x, y ] } }
    end

    # [min x, max x, min y, max y] of a polyline.
    def bounding_box(points)
      xs = points.map { |p| p[0] }
      ys = points.map { |p| p[1] }
      [ xs.min, xs.max, ys.min, ys.max ]
    end

    # Whether the outer box contains the inner one, with half a point of slack.
    def box_contains?(outer, inner)
      outer[0] - 0.5 <= inner[0] && outer[1] + 0.5 >= inner[1] &&
        outer[2] - 0.5 <= inner[2] && outer[3] + 0.5 >= inner[3]
    end

    def box_dims(box)
      [ box[1] - box[0], box[3] - box[2] ]
    end

    def area_of(points)
      xs = points.map { |p| p[0] }
      ys = points.map { |p| p[1] }
      (xs.max - xs.min) * (ys.max - ys.min)
    end

    # Some TablEdit digits are emitted as two nearby, independent outline
    # paths rather than one outer contour with a contained inner contour. A
    # pair at the same x/y is one printed digit, not two notes. Keep separate
    # strings intact: their centers are separated by roughly one staff-line
    # interval, much more than this small contour-pair tolerance.
    def merge_close_digit_instances(instances, labels, shapes)
      merged = []
      instances.sort_by { |instance| [ instance[:x], instance[:y] ] }.each do |instance|
        label = labels[instance[:shape]]
        previous = merged.find do |candidate|
          label && candidate[:label] == label &&
            (instance[:x] - candidate[:x]).abs <= 1.0 &&
            (instance[:y] - candidate[:y]).abs <= 1.5
        end
        if previous
          previous[:x] = (previous[:x] + instance[:x]) / 2.0
          if area_of(shapes[instance[:shape]].flatten(1)) > area_of(shapes[previous[:shape]].flatten(1))
            previous[:shape] = instance[:shape]
          end
        else
          merged << instance.merge(label: label)
        end
      end
      merged.each { |instance| instance.delete(:label) }
    end

    # --- rasterization and digit recognition -----------------------------

    # Rasterizes a glyph (array of contour polylines) into a 0/1 grid using
    # even-odd fill across contours, so inner contours render as holes.
    # Row 0 is the top of the glyph.
    def rasterize(glyph, scale: 6)
      contours = glyph.map { |polyline| Array(polyline) }
      contours = [ contours ] unless contours.first.is_a?(Array) && contours.first.first.is_a?(Array)
      all_points = contours.flatten(1)
      xs = all_points.map { |p| p[0] }
      ys = all_points.map { |p| p[1] }
      x0 = xs.min
      y1 = ys.max
      width = [ ((xs.max - x0) * scale).round, 1 ].max + 1
      height = [ ((y1 - ys.min) * scale).round, 1 ].max + 1

      grid = Array.new(height) { Array.new(width, 0) }
      (0...height).each do |row|
        py = y1 - (row + 0.5) / scale.to_f
        crossings = []
        contours.each do |polyline|
          polygon_edges(polyline).each do |a, b|
            next unless (a[1] > py) != (b[1] > py)

            crossings << ((a[0] + (py - a[1]) * (b[0] - a[0]) / (b[1] - a[1]) - x0) * scale).round
          end
        end
        crossings.sort.each_cons(2) do |start, finish|
          grid[row][start.clamp(0, width - 1)..finish.clamp(0, width - 1)] = [ 1 ] * (finish.clamp(0, width - 1) - start.clamp(0, width - 1) + 1)
        end
      end
      # Even-odd: subtract the fills of every contour after the outer one.
      (1...contours.length).each do |index|
          (0...height).each do |row|
            py = y1 - (row + 0.5) / scale.to_f
            crossings = []
            polygon_edges(contours[index]).each do |a, b|
              next unless (a[1] > py) != (b[1] > py)

              crossings << ((a[0] + (py - a[1]) * (b[0] - a[0]) / (b[1] - a[1]) - x0) * scale).round
            end
            crossings.sort.each_cons(2) do |start, finish|
              row_slice = grid[row]
              (start.clamp(0, width - 1)..finish.clamp(0, width - 1)).each { |col| row_slice[col] = 0 }
            end
          end
      end
      grid
    end

    def polygon_edges(polyline)
      edges = polyline.each_cons(2).to_a
      edges << [ polyline.last, polyline.first ] if polyline.length > 2
      edges
    end

    # Flood-fills the exterior background; enclosed empty regions are holes.
    def holes(grid)
      height = grid.length
      width = grid[0].length
      exterior = Array.new(height) { Array.new(width, false) }
      queue = []
      width.times { |x| queue << [ 0, x ] if grid[0][x].zero? }
      width.times { |x| queue << [ height - 1, x ] if grid[height - 1][x].zero? }
      height.times { |y| queue << [ y, 0 ] if grid[y][0].zero? }
      height.times { |y| queue << [ y, width - 1 ] if grid[y][width - 1].zero? }

      unless queue.empty?
        seen = queue.dup
        queue.each { |y, x| exterior[y][x] = true }
        while (cell = queue.pop)
          y, x = cell
          [ [ y + 1, x ], [ y - 1, x ], [ y, x + 1 ], [ y, x - 1 ] ].each do |ny, nx|
            next unless ny.between?(0, height - 1) && nx.between?(0, width - 1)
            next if exterior[ny][nx] || grid[ny][nx].positive?

            exterior[ny][nx] = true
            queue << [ ny, nx ]
          end
        end
      end

      found = []
      visited = Array.new(height) { Array.new(width, false) }
      height.times do |y|
        width.times do |x|
          next if grid[y][x].positive? || exterior[y][x] || visited[y][x]

          area = 0
          sum_y = 0
          cells = [ [ y, x ] ]
          visited[y][x] = true
          while (cell = cells.pop)
            cy, cx = cell
            area += 1
            sum_y += cy
            # Exterior flood-fill marked every empty boundary cell. A hole
            # cell is interior, so all four neighbours are within the grid.
            [ [ cy + 1, cx ], [ cy - 1, cx ], [ cy, cx + 1 ], [ cy, cx - 1 ] ].each do |ny, nx|
              next if visited[ny][nx] || grid[ny][nx].positive?

              visited[ny][nx] = true
              cells << [ ny, nx ]
            end
          end
          found << { area: area, y: sum_y / area }
        end
      end
      found
    end

    # Pure-geometry digit guess from the glyph outline.
    def digit_from_geometry(glyph)
      # A 1 with a flag can enclose a small hole, and the outline rules can
      # call a narrow shape a 0, so a narrow glyph is a 1 first.
      points = glyph.flatten(1)
      return 1 if points.any? && (points.map(&:first).minmax.reduce(:-).abs) < 0.5 * (points.map(&:last).minmax.reduce(:-).abs)

      outline_digit = tabl_edit_outline_digit(glyph)
      return outline_digit unless outline_digit.nil?

      grid = rasterize(glyph)
      height = grid.length
      width = grid[0].length
      hole_list = holes(grid)

      if hole_list.length == 2
        return 8
      elsif hole_list.length.positive?
        hole = hole_list.max_by { |h| h[:area] }
        ratio = hole[:area].to_f / (width * height)
        relative_y = 1.0 - (hole[:y] + 1).to_f / height # 0 = bottom of the glyph
        return 9 if relative_y > 0.62
        if relative_y < 0.38
          return ratio < 0.08 ? 4 : 6 # a 4's triangular hole is small
        end
        return ratio >= 0.12 ? 0 : 4
      end

      ink_per_row = grid.map { |row| row.count(1) }
      bottom = ink_per_row.last(3).sum.to_f / (3 * width)
      top = ink_per_row.first(3).sum.to_f / (3 * width)
      aspect = width.to_f / height

      # An open zero (tab "0" drawn like a C): solid on the left, with a
      # gap in the middle of the right side while the top and bottom curl
      # around.
      band = grid[(height * 0.42).round..(height * 0.58).round]
      band_right = band.sum { |row| row[(-width / 4)..].count(1) }.to_f / [ band.length * (width / 4), 1 ].max
      band_left = band.sum { |row| row[0...(width / 4)].count(1) }.to_f / [ band.length * (width / 4), 1 ].max
      return 0 if band_right < 0.3 && band_left > 0.6

      top_rows = grid.first(3)
      tl = top_rows.sum { |row| row[0...(width / 3)].count(1) }
      tr = top_rows.sum { |row| row[(-width / 3)..].count(1) }
      mid = grid[(height * 0.35).round..(height * 0.65).round]
      mid_l = mid.sum { |row| row[0...(width / 3)].count(1) }.to_f / [ mid.length * (width / 3), 1 ].max
      mid_r = mid.sum { |row| row[(-width / 3)..].count(1) }.to_f / [ mid.length * (width / 3), 1 ].max

      return 1 if aspect < 0.42
      return nil if aspect > 1.0 # wide shapes are tie arcs, not digits
      return 2 if bottom > 0.55
      # A 4 has a full top bar with an empty middle right; a 7 keeps its
      # diagonal running down the middle right and ends sparse at the bottom.
      return 4 if tl <= 4 && tr >= 8 && mid_r < 0.15
      return 7 if tr >= 6 && tl <= tr / 2 && mid_r >= 0.15 && bottom < 0.3
      return 5 if mid_l >= 0.3 && tl >= tr
      mid_r > mid_l ? 3 : 5
    end

    # TablEdit's vector export uses one repeated outline font for the tab
    # digits. Its glyphs are stroke paths rather than filled contours, so the
    # generic filled-contour heuristics above cannot distinguish its open 0,
    # 2, 4, and 5 reliably. The path-point bands are stable across glyph
    # sizes in that export and are deliberately narrow; unknown vector fonts
    # fall through to the generic classifier and retain the warning.
    def tabl_edit_outline_digit(glyph)
      points = glyph.flatten(1)
      return if points.empty?

      xs = points.map(&:first)
      ys = points.map(&:last)
      aspect = (xs.max - xs.min).to_f / [ ys.max - ys.min, 1 ].max
      point_count = points.length

      return 0 if point_count.between?(135, 160) && aspect.between?(0.35, 0.8)
      return 2 if point_count.between?(330, 365) && aspect.between?(0.45, 0.7)
      return 4 if point_count.between?(285, 310) && aspect.between?(0.6, 0.9)
      return 3 if point_count.between?(360, 390) && aspect.between?(0.5, 0.58)
      return 5 if point_count.between?(360, 390) && aspect.between?(0.58, 0.75)

      nil
    end

    def glyph_png(glyph, scale: 8, pad: 8)
      points = glyph.flatten(1)
      xs = points.map(&:first)
      ys = points.map(&:last)
      x0 = xs.min
      y1 = ys.max
      width = [ ((xs.max - x0) * scale).round, 1 ].max + pad * 2 + 1
      height = [ ((y1 - ys.min) * scale).round, 1 ].max + pad * 2 + 1
      grid = Array.new(height) { Array.new(width, 0) }

      glyph.each do |polyline|
        polyline.each_cons(2) do |first, second|
          x_start = (pad + (first[0] - x0) * scale).round
          y_start = (pad + (y1 - first[1]) * scale).round
          x_finish = (pad + (second[0] - x0) * scale).round
          y_finish = (pad + (y1 - second[1]) * scale).round
          steps = [ (x_finish - x_start).abs, (y_finish - y_start).abs, 1 ].max
          steps.times do |step|
            fraction = step.to_f / steps
            x = (x_start + (x_finish - x_start) * fraction).round
            y = (y_start + (y_finish - y_start) * fraction).round
            [ [ y, x ], [ y - 1, x ], [ y + 1, x ], [ y, x - 1 ], [ y, x + 1 ] ].each do |py, px|
              grid[py][px] = 1 if py.between?(0, height - 1) && px.between?(0, width - 1)
            end
          end
        end
      end
      grid
    end

    def to_png(height, width, rows)
      raw = rows.map { |row| [ 0 ] + row }.flatten.pack("C*")
      idat = Zlib.deflate(raw)
      chunk = lambda do |type, payload|
        [ payload.bytesize ].pack("N") + type + payload + [ Zlib.crc32(type + payload) ].pack("N")
      end
      ihdr = [ width, height, 8, 0, 0, 0, 0 ].pack("N2C5")
      [ "\x89PNG\r\n\x1a\n".b, chunk.call("IHDR", ihdr), chunk.call("IDAT", idat), chunk.call("IEND", "".b) ].join
    end

    def ocr_shape(glyph, whitelist)
      return nil unless tesseract_available?

      @ocr_cache ||= {}
      cache_key = [ glyph_signature(glyph.flatten(1)), whitelist ]
      return @ocr_cache[cache_key] if @ocr_cache.key?(cache_key)

      read = read_shape(glyph, whitelist)
      return nil if read.nil?

      @ocr_cache[cache_key] = read[:value]
    end

    # Reads the glyphs label_digit will ask about (those geometry leaves at 3 or
    # 5) into the cache.
    def prefetch_digit_reads(shapes)
      prefetch_shape_reads(shapes.select { |shape| [ 3, 5 ].include?(digit_from_geometry(shape)) }, DIGIT_WHITELIST)
    end

    # Reads the glyphs ocr_shape will be asked about with whitelist into the
    # cache. Each Tesseract read is its own process, so the reads run on a few
    # threads and overlap while they wait. A read that fails is not cached, so
    # ocr_shape still tries it again later, as before.
    def prefetch_shape_reads(shapes, whitelist)
      return unless tesseract_available?

      @ocr_cache ||= {}
      jobs = shapes.map { |shape| [ [ glyph_signature(shape.flatten(1)), whitelist ], shape ] }
      jobs = jobs.uniq(&:first).reject { |key, _| @ocr_cache.key?(key) }
      PdfCommand.thread_map(jobs, workers: 4) { |(_key, shape)| read_shape(shape, whitelist) }.each_with_index do |read, index|
        @ocr_cache[jobs[index].first] = read[:value] if read
      end
    end

    # One Tesseract read of a glyph: { value: } when Tesseract ran (the value
    # is nil when its text is not a single character), nil when it failed.
    def read_shape(glyph, whitelist)
      Tempfile.create([ "playtab-glyph", ".png" ]) do |file|
        rows = glyph_png(glyph).map { |row| row.map { |value| value.positive? ? 0 : 255 } }
        File.binwrite(file.path, to_png(rows.length, rows.first.length, rows))
        file.flush
        output, _error, status = PdfCommand.capture3("tesseract", file.path, "stdout", "--psm", "10",
          "-c", "tessedit_char_whitelist=#{whitelist}")
        next nil unless status.success?

        match = output.strip.match(/\A([A-Z0-9()])\z/i)
        { value: match&.[](1)&.upcase }
      end
    rescue StandardError
      nil
    end

    def tesseract_available?
      return @tesseract_available unless @tesseract_available.nil?

      @tesseract_available = system("which tesseract > /dev/null 2>&1", exception: false)
    end

    # Vector-only PDFs have no text operators for their title block. Render a
    # bounded crop of page one and use OCR only for the three metadata lines;
    # the musical geometry remains recognized from the PDF paths below.
    def header_metadata(data, receiver, system)
      return {} unless data && receiver && system && pdftoppm_available? && tesseract_available?

      box = receiver.page_size.to_a
      return {} unless box.length >= 4

      page_width = (box[2].to_f - box[0].to_f).abs
      page_height = (box[3].to_f - box[1].to_f).abs
      return {} unless page_width.positive? && page_height.positive?

      staff_top = page_height - (system[:top].to_f - box[1].to_f)
      words = HEADER_PASSES.reduce(nil) do |merged, (dpi, psm)|
        read = header_words_pass(data, page_width, staff_top, dpi, psm)
        merged.nil? ? read : merge_header_words(merged, read)
      end
      metadata = metadata_from_header_lines(header_lines(words.to_a))
      metadata.merge(capo_from_header(data, page_width, staff_top))
    rescue StandardError
      {}
    end

    # The printed "Capo. fret N" label, read from the whole band above the
    # first staff (the label sits lower than the title block). A capo is in use
    # only when that label is printed; its fret is the number printed after it.
    def capo_from_header(data, page_width, staff_top)
      # OCR reads the small-caps "Capo" as "Caro" or "Capn" as often as not, and
      # the label is read by one segmentation mode and not another.
      label = [ 4, 6 ].lazy.filter_map do |psm|
        lines = header_lines(header_words_pass(data, page_width, staff_top, HEADER_PASSES.first.first, psm, height_ratio: 1.0))
        lines.map { |line| line[:text] }.find { |text| text.match?(CAPO_LABEL) }
      end.first
      return {} if label.nil?

      fret = label[/#{CAPO_LABEL.source}\D{0,12}?(\d{1,2})\b/i, 1]
      fret && fret.to_i.positive? ? { capo_fret: fret.to_i } : { capo_marked: true }
    rescue StandardError
      {}
    end

    # Renders the header band above the first staff and reads its words. Each
    # word is returned in fractions of the band, so passes at different
    # resolutions line up.
    def header_words_pass(data, page_width, staff_top, dpi, psm, height_ratio: 0.91)
      pixel_width = (page_width * dpi / 72.0).round
      pixel_height = (staff_top * dpi / 72.0 * height_ratio).round
      return [] unless pixel_width.positive? && pixel_height.positive?

      Dir.mktmpdir("playtab-header") do |directory|
        pdf_path = File.join(directory, "source.pdf")
        image_prefix = File.join(directory, "header")
        image_path = "#{image_prefix}.png"
        File.binwrite(pdf_path, data)
        _output, status = PdfCommand.capture2e(
          "pdftoppm", "-f", "1", "-l", "1", "-r", dpi.to_s,
          "-png", "-singlefile", "-x", "0", "-y", "0",
          "-W", pixel_width.to_s, "-H", pixel_height.to_s, pdf_path, image_prefix
        )
        return [] unless status.success? && File.file?(image_path)

        output, status = PdfCommand.capture2e("tesseract", image_path, "stdout", "--psm", psm.to_s, "tsv")
        return [] unless status.success?

        ocr_words(output).map do |word|
          word.merge(x: word[:left] / pixel_width.to_f, y: word[:top] / pixel_height.to_f,
            w: word[:width] / pixel_width.to_f, h: word[:height] / pixel_height.to_f)
            .slice(:x, :y, :w, :h, :conf, :text)
        end
      end
    end

    # Tesseract word rows (level 5) with their pixel boxes and confidence.
    def ocr_words(tsv)
      tsv.to_s.each_line.drop(1).filter_map do |line|
        fields = line.chomp.split("\t", -1)
        next unless fields.length >= 12 && fields[0] == "5"
        text = fields[11].to_s.strip
        next unless text.match?(/[[:alnum:]]/)

        { left: fields[6].to_f, top: fields[7].to_f, width: fields[8].to_f, height: fields[9].to_f,
          conf: fields[10].to_f, text: text }
      end
    end

    # Each word the second pass read is paired with the first pass's word whose
    # centre is nearest, if they overlap. Of a pair, the reading with the
    # higher confidence is kept, so a tall capital read as "(J" in one pass can
    # be replaced by its clean reading in the other. Unpaired words are added.
    def merge_header_words(primary, secondary)
      merged = primary.dup
      secondary.each do |word|
        best = nil
        best_distance = nil
        merged.each_with_index do |candidate, index|
          dx = (candidate[:x] + candidate[:w] / 2 - (word[:x] + word[:w] / 2)).abs
          dy = (candidate[:y] - word[:y]).abs
          next unless dx <= [ candidate[:w], word[:w] ].max / 2 && dy <= [ candidate[:h], word[:h] ].min * 0.6

          distance = dx + dy
          best, best_distance = index, distance if best_distance.nil? || distance < best_distance
        end
        if best.nil?
          merged << word
        elsif header_word_preferred?(word, merged[best])
          merged[best] = word
        end
      end
      merged
    end

    # A tall capital is often read with a stray "(" in front ("(JHISKY",
    # "(id."), so a reading without that prefix wins over one that has it.
    # Otherwise the higher confidence wins.
    def header_word_preferred?(word, other)
      word_stray = word[:text].start_with?("(")
      other_stray = other[:text].start_with?("(")
      return !word_stray if word_stray != other_stray

      word[:conf] > other[:conf]
    end

    # Groups words into lines by their vertical position and orders each line
    # left to right, in the { top:, text: } shape the metadata reads.
    def header_lines(words)
      rows = []
      words.sort_by { |word| word[:y] }.each do |word|
        row = rows.last
        if row && (word[:y] - row[:top]).abs <= word[:h] * 0.6
          row[:words] << word
        else
          rows << { top: word[:y], words: [ word ] }
        end
      end
      rows.map { |row| { top: row[:top], text: row[:words].sort_by { |word| word[:x] }.map { |word| word[:text] }.join(" ") } }
    end

    def metadata_from_header_lines(lines)
      texts = lines.map { |line| normalize_header_text(line[:text].to_s.strip) }
        .select { |text| text.scan(/\p{L}/).length >= 2 }
      arranger_index = texts.index { |text| text.match?(/\barrang(?:ed|er|ement)?\b/i) }
      subtitle_index = texts.index { |text| text.match?(WEB_ADDRESS_PATTERN) }
      capo_index = texts.index { |text| text.match?(/\bcapo\b/i) }
      title_index = texts.each_index.find do |index|
        index != arranger_index && index != subtitle_index && index != capo_index
      end

      {
        title: title_index && texts[title_index],
        subtitle: subtitle_index && texts[subtitle_index],
        arranger: arranger_index && texts[arranger_index]
      }.compact
    end

    # Petite-caps print mixes capitals with small capitals, and OCR reads that
    # as mixed case. When most letters are capitals the print's case is not
    # recoverable, so each word is title-cased. A web address is read as one
    # token and lower-cased, since its case is not part of the text.
    def normalize_header_text(text)
      # A stray "(" at the start of a line with no ")" in it is a misread of a
      # tall capital, not punctuation of the text.
      text = text.sub(/\A\((?![^)]*\))/, "").lstrip
      return normalize_web_address(text) if text.match?(WEB_ADDRESS_PATTERN)

      letters = text.scan(/\p{L}/)
      return text if letters.empty? || letters.count { |letter| letter == letter.upcase } < letters.length * 0.6

      text.split(" ").map(&:capitalize).join(" ")
    end

    # Joins the dots of an address that OCR spaced out, restores a "www." that
    # OCR read as a stray "WW", and drops a repeated top-level domain ("...com
    # COM"). The address itself is lower-cased.
    def normalize_web_address(text)
      tokens = text.gsub(/[[:space:]]*\.[[:space:]]*/, ".").split(/[[:space:]]+/)
      words = tokens.each_with_object([]) do |token, out|
        last = out.last
        if last&.match?(/\A\(?ww+\.?\z/i) && token.include?(".")
          out[-1] = "www.#{token}"
        elsif last&.downcase&.end_with?(".#{token.downcase}")
          next
        elsif token.match?(/\A(?:com|org|net|io)\z/i) && last&.match?(/\A[[:alnum:]][[:alnum:].]*[[:alnum:]]\z/)
          # A top-level domain OCR split off the host ("playbetterbanio COM").
          out[-1] = "#{last}.#{token}"
        else
          out << token
        end
      end
      words.map { |word| word.include?(".") ? word.downcase : word }.join(" ")
    end

    def pdftoppm_available?
      return @pdftoppm_available unless @pdftoppm_available.nil?

      @pdftoppm_available = system("which pdftoppm > /dev/null 2>&1", exception: false)
    end

    def label_digit(glyph)
      return nil if paren_side(glyph)

      guess = digit_from_geometry(glyph)
      return guess unless [ 3, 5 ].include?(guess)

      # Geometry cannot reliably tell 3, 5 and 7 apart in every font, and a 7
      # whose top bar is heavy reads as a 3. Tesseract breaks the tie among
      # those three; an 8 or other read is not trusted over the geometry.
      ocr = Integer(ocr_shape(glyph, DIGIT_WHITELIST), exception: false)
      [ 3, 5, 7 ].include?(ocr) ? ocr : guess
    end

    # A muted string is drawn as an X: one closed outline of straight strokes
    # (twelve, for the two crossing bars), with no enclosed hole. A digit has
    # curved strokes, so its outline has many more points than corners.
    def muted_x_glyph?(glyph)
      return false unless glyph.length == 1 && glyph.first.length == 13

      grid = rasterize(glyph)
      xs = glyph.flatten(1).map(&:first)
      ys = glyph.flatten(1).map(&:last)
      ratio = (xs.max - xs.min) / (ys.max - ys.min)
      holes(grid).empty? && ratio.between?(0.8, 1.3)
    end

    # The rest kinds, by the Bravura glyph that prints each one. Their values
    # are PdfRecognizer's table (a power of two of the quarter: -2 whole,
    # -1 half, 0 quarter, 1 eighth, 2 sixteenth), shared with the text route.
    REST_GLYPH_BY_KIND = {
      whole: "\uE4E3", half: "\uE4E4", quarter: "\uE4E5", eighth: "\uE4E6", sixteenth: "\uE4E7"
    }.freeze

    def rest_beam_count(kind)
      PdfRecognizer::SMUFL_REST_BEAM_COUNTS.fetch(REST_GLYPH_BY_KIND.fetch(kind))
    end

    # Recognize common music-font rest contours used in vector exports. The
    # flag rests have distinct height/width profiles; quarter rests are taller
    # and narrower. Half and whole rests are short bars whose staff position
    # carries the distinction (half on the middle line, whole on the second
    # line from top). Unknown shapes stay with spacing inference.
    def rest_kind(glyph, y: nil, system: nil)
      points = glyph.flatten(1)
      return if points.empty?

      xs = points.map(&:first)
      ys = points.map(&:last)
      width = xs.max - xs.min
      height = ys.max - ys.min
      aspect = width / [ height, 0.01 ].max
      staff_unit = if system && system[:lines].length >= 2
        (system[:lines][0] - system[:lines][1]).abs / 10.0
      else
        1.0
      end
      staff_unit = 1.0 if staff_unit.zero?
      normalized_width = width / staff_unit
      normalized_height = height / staff_unit
      if normalized_height >= 11.0 && normalized_width <= 9.0
        return :quarter if normalized_width >= 3.0 && aspect <= 0.38
        return :sixteenth if normalized_height.between?(10.0, 13.5) && aspect.between?(0.38, 0.48)
      elsif normalized_height.between?(6.0, 10.0) && normalized_width >= 3.0 && aspect.between?(0.42, 0.58)
        return :eighth
      elsif normalized_height.between?(2.0, 4.5) && normalized_width.between?(4.0, 8.0) && y && system
        lines = system[:lines]
        middle = lines[2]
        whole_line = lines[1]
        return :half if (y - middle).abs <= (lines[0] - lines[1]).abs * 0.35
        return :whole if (y - whole_line).abs <= (lines[0] - lines[1]).abs * 0.35
      end
      nil
    end

    def rest_glyph?(glyph)
      !rest_kind(glyph).nil?
    end

    # Whole and half rests are short horizontal bars, which cluster_glyphs
    # intentionally omits as too small to be tab digits. Gather just those
    # contours whose size and conventional staff position identify a rest.
    def short_rest_instances(receiver, system)
      staff_unit = (system[:lines][0] - system[:lines][1]).abs / 10.0
      staff_unit = 1.0 if staff_unit.zero?
      receiver.subpaths.filter_map do |subpath|
        points = flattened_subpath(subpath)
        next if points.empty?

        xs = points.map(&:first)
        ys = points.map(&:last)
        width = (xs.max - xs.min) / staff_unit
        height = (ys.max - ys.min) / staff_unit
        next unless width.between?(4.0, 8.0) && height.between?(2.0, 4.5)

        x = (xs.min + xs.max) / 2.0
        y = (ys.min + ys.max) / 2.0
        kind = rest_kind([ points ], y: y, system: system)
        { x: x, kind: kind } if kind
      end
    end

    # "(" or ")" when a glyph is a ghost-note parenthesis, otherwise nil. A
    # parenthesis is a thin, tall stroke, as a 1 is, so tesseract decides.
    def paren_side(glyph)
      points = glyph.flatten(1)
      return if points.empty?

      xs = points.map(&:first)
      ys = points.map(&:last)
      return unless (xs.max - xs.min) <= 3.5 && (ys.max - ys.min).between?(8.5, 12.5)

      char = ocr_shape(glyph, PAREN_WHITELIST)
      char if [ "(", ")" ].include?(char)
    end

    # A note in parentheses: a "(" just left of the digit and a ")" just right
    # of it, on the same string. The text route keeps such notes as ghosts.
    def ghost_note?(parens, x, string_line)
      on_string = ->(paren) { paren[:string] == string_line }
      left = parens.any? { |paren| paren[:side] == "(" && on_string.call(paren) && (x - paren[:x]).between?(0.5, 7) }
      right = parens.any? { |paren| paren[:side] == ")" && on_string.call(paren) && (paren[:x] - x).between?(0.5, 7) }
      left && right
    end

    # A fret of ten or more is two digit glyphs on one string, a few points
    # apart, drawn as one note. Only a leading 1 or 2 can start such a fret.
    def merge_two_digit_frets(notes)
      notes.sort_by { |note| [ note[:string], note[:x] ] }.each_with_object([]) do |note, merged|
        prev = merged.last
        joined = prev && prev[:string] == note[:string] && (note[:x] - prev[:x]).between?(0.5, 5.5) &&
          prev[:fret].between?(1, 2) && (prev[:fret] * 10 + note[:fret]).between?(10, 24)
        if joined
          merged[-1] = prev.merge(x: (prev[:x] + note[:x]) / 2.0, fret: prev[:fret] * 10 + note[:fret])
        else
          merged << note
        end
      end
    end

    # The string a digit labels: the line nearest its centre, within the
    # tolerance for a digit that sits just above or below its string. A digit
    # whose ink is heavy at the top (a 7) has its centroid high, so when the
    # centroid is clearly above its bounding-box centre that centre is tried.
    def string_for_glyph(system, instance)
      ys = Array(instance[:points]).map { |_x, y| y }
      centres = [ instance[:y] ]
      # Only a glyph whose ink sits clearly high (a 7's bar) is rescued; a
      # symmetric glyph such as a muted X keeps its centroid.
      centres << (ys.min + ys.max) / 2.0 if ys.any? && instance[:y] - (ys.min + ys.max) / 2.0 >= 0.8
      centres.each do |y|
        line = system[:lines].min_by { |candidate| (candidate - 2.9 - y).abs }
        tolerance = line == system[:lines].first ? 5.25 : 4.5
        return line if (line - 2.9 - y).abs <= tolerance
      end
      nil
    end

    # --- score assembly ---------------------------------------------------

    def build_score(receivers, systems, filename, data: nil)
      notes = []
      ties = []
      chords = []
      techniques = []
      fingerings = []
      strums = []
      repeats = []
      capo = nil
      tuning_label = nil
      measure_index = 0
      @rhythm_sources = []
      ticks = page_bar_ticks(receivers, systems)
      header = header_metadata(data, receivers.find { |candidate| (recover_staffs(candidate) & [ systems.first ]).any? }, systems.first)

      systems.each do |system|
        PdfCommand.check_deadline!
        receiver = receivers.find { |candidate| (recover_staffs(candidate) & [ system ]).any? }
        raise Error, "Internal vector recognition error." if receiver.nil?

        edges, boundaries = barlines(receiver, system)
        next if boundaries.length < 2
        capo ||= header[:capo_fret] || (capo_for_system(receiver, system, boundaries) if header[:capo_marked])
        tuning_label ||= tuning_label_for_system(receiver, system)

        pair_at = lambda do |x|
          # Repeat barlines in this export are separated by roughly 8–9
          # points; ordinary single barlines remain one edge at the boundary.
          edges.count { |edge| (edge - x).abs < 10 } >= 2
        end
        repeats << { measure: measure_index, location: "left", direction: "start" } if pair_at.call(boundaries.first)
        repeats << { measure: measure_index + boundaries.length - 2, location: "right", direction: "end" } if pair_at.call(boundaries.last)

        by_bar, marks, rests = system_events(receiver, system, boundaries)
        by_measure = by_bar.transform_keys { |bar| measure_index + bar }
        by_measure.each { |measure, bar_notes| bar_notes.each { |note| note[:measure] = measure } }
        system_measure_start = measure_index
        measure_of = lambda do |x|
          index = (0...(boundaries.length - 1)).find { |i| x >= boundaries[i] && x < boundaries[i + 1] }
          index.nil? ? nil : system_measure_start + index
        end

        by_measure.sort.each do |measure, measure_notes|
          measure_notes = merge_two_digit_frets(measure_notes)
          bar = measure - system_measure_start
          @rhythm_sources << assign_rhythm(measure_notes, boundaries[bar], boundaries[bar + 1], marks, ticks, rests.fetch(bar, []))
          measure_notes.each do |note|
            notes << {
              measure: note[:measure],
              position: note[:position],
              string: note[:string],
              fret: note[:fret],
              dead: note[:dead] == true,
              ghost: note[:ghost]
            }
          end
        end
        fingerings_for_system(receiver, system, measure_of, by_measure.values.flatten, fingerings)
        strums_for_system(receiver, system, measure_of, by_measure.values.flatten, strums)
        slide_ins_for_system(receiver, system, measure_of, by_measure.values.flatten, techniques)
        measure_index += boundaries.length - 1

        ties_for_system(receiver, system, by_measure.values.flatten, ties)
        chords_for_system(receiver, system, measure_of, chords)
        techniques_for_system(receiver, system, measure_of, by_measure.values.flatten, techniques)
      end

      if notes.empty?
        raise Error, "No tablature notes were found in the vector data."
      end

      {
        title: header[:title] || File.basename(filename.to_s, ".*"),
        subtitle: header[:subtitle],
        arranger: header[:arranger],
        capo: capo,
        tuning_label: tuning_label,
        measures: measure_index,
        time_signature: meter_for_ticks(ticks),
        notes: notes.sort_by { |note| [ note[:measure], note[:position], note[:string] ] },
        tempo: nil,
        sections: [],
        chords: chords,
        rests: [],
        measure_signatures: Array.new(measure_index) { meter_for_ticks(ticks) },
        chord_diagrams: [],
        endings: [],
        repeats: repeats,
        lyrics: nil,
        techniques: techniques,
        fingerings: fingerings,
        strums: strums,
        ties: ties,
        warnings: [
          "Vector PDF: digits were matched from drawing geometry; verify the frets and tuning before publishing.",
          "No printed tempo was found; review the imported tempo."
        ].tap do |warnings|
          spacing_bars = @rhythm_sources.count(:spacing)
          if spacing_bars.positive?
            warnings.insert(1, "PDF note timing is inferred from horizontal layout in #{spacing_bars} of #{@rhythm_sources.length} bars and rounded to the nearest sixteenth-note position.")
          end
          warnings << "The vector PDF tuning label was not recognized; review the imported tuning." if tuning_label.nil?
          warnings << "The vector PDF capo marker was not recognized; review the imported fret display." if capo.nil?
          warnings << "No vector chord names were confidently recognized." if chords.empty?
          warnings << "No vector technique labels were confidently recognized." if techniques.empty?
          warnings << "No vector right-hand fingering labels were confidently recognized." if fingerings.empty?
        end
      }
    end

    # The note candidates of one system, grouped by bar (0-based within the
    # system), with the system's stems and beams.
    def system_events(receiver, system, boundaries)
        # The outer glyph outlines extend several points beyond both edge
        # staff lines; keep them in the candidate set and let the line-offset
        # check in string_for_glyph reject unrelated page marks.
        in_staff = lambda do |x, y|
          x.between?(system[:x0] - 10, system[:x1] + 10) && y.between?(system[:bottom] - 6, system[:top] + 8)
        end
        shapes, instances = cluster_glyphs(receiver, in_staff)
        instances.reject! { |instance| arrowhead_direction(shapes[instance[:shape]]) }
        prefetch_digit_reads(shapes)
        # A muted X is a note with no pitch: fret 0 and dead, as the text route
        # reads it. Its geometry is not a digit.
        muted = shapes.map { |shape| muted_x_glyph?(shape) }
        digit_labels = shapes.each_with_index.map { |shape, index| muted[index] ? nil : label_digit(shape) }
        instances = merge_close_digit_instances(instances, digit_labels, shapes)

        by_bar = Hash.new { |hash, key| hash[key] = [] }
        marks = rhythm_marks(receiver, system)
        marks[:triplets] = triplet_spans(receiver, system, marks)
        # The string-name letters (TAB) sit just inside the left edge, where a
        # first note can also sit. A note has a stem below it; a letter does not.
        label_cutoff = boundaries.first + 8
        stem_xs = marks[:stems].map { |stem| stem[:x] }
        parens = instances.filter_map do |instance|
          side = paren_side(shapes[instance[:shape]])
          line = string_for_glyph(system, instance)
          { side: side, x: instance[:x], string: line } if side && line
        end
        rests = Hash.new { |hash, key| hash[key] = [] }
        stem_guard = [ 6.0, (system[:lines][0] - system[:lines][1]).abs * 1.1 ].max
        short_rest_instances(receiver, system).each do |rest|
          next if marks[:stems].any? { |stem| (stem[:x] - rest[:x]).abs <= stem_guard }

          rest_bar = (0...(boundaries.length - 1)).find { |i| rest[:x] >= boundaries[i] && rest[:x] < boundaries[i + 1] }
          rests[rest_bar] << rest unless rest_bar.nil?
        end
        instances.each do |instance|
          next if instance[:x] < label_cutoff
          next if instance[:x] < boundaries.first + 20 && stem_xs.none? { |x| (x - instance[:x]).abs <= 6 }
          # A stemless glyph of eighth size is a rest only when it sits in
          # the staff; a digit with a stem under it is a note.
          rest_type = rest_kind(shapes[instance[:shape]], y: instance[:y], system: system)
          # A rest sits within the staff's lines; a small mark above or below
          # the staff (an ornament, a fingering) is neither a rest nor a note.
          rest_type = nil unless instance[:y].between?(system[:bottom] - 2, system[:top] + 2)
          # A numeric OCR label is not decisive: Bravura eighth and
          # sixteenth rests are read as 0 and 1. Geometry identifies their
          # contours; nearby note stems remain a positive fret safeguard.
          if stem_xs.any? { |x| (x - instance[:x]).abs <= stem_guard }
            rest_type = nil
          end
          if rest_type
            rest_bar = (0...(boundaries.length - 1)).find { |i| instance[:x] >= boundaries[i] && instance[:x] < boundaries[i + 1] }
            rests[rest_bar] << { x: instance[:x], kind: rest_type } unless rest_bar.nil?
            next
          end
          # Tab digits sit just above their string line; the digit center is
          # offset from the line it labels.
          line = string_for_glyph(system, instance)
          next if line.nil?
          fret = muted[instance[:shape]] ? 0 : digit_labels[instance[:shape]]
          next if fret.nil?

          bar = (0...(boundaries.length - 1)).find { |i| instance[:x] >= boundaries[i] && instance[:x] < boundaries[i + 1] }
          next if bar.nil?

          by_bar[bar] << {
            x: instance[:x],
            string: system[:lines].index(line),
            fret: fret.to_i,
            dead: muted[instance[:shape]],
            ghost: ghost_note?(parens, instance[:x], line)
          }
        end

      [ by_bar, marks, rests ]
    end

    def capo_for_system(receiver, system, boundaries)
      zone = lambda do |x, y|
        x.between?(system[:x0] - 10, system[:x1] + 10) && y.between?(system[:top] + 10, system[:top] + 30)
      end
      shapes, instances = cluster_glyphs(receiver, zone)
      instances.filter_map do |instance|
        next unless instance[:x].between?(boundaries.first + 60, boundaries[1] - 2)

        digit = tabl_edit_outline_digit(shapes[instance[:shape]])
        digit ||= digit_from_geometry(shapes[instance[:shape]])
        digit.to_i if digit && digit.to_i.positive?
      end.first
    end

    # The tuning column is drawn as the same outline font as the chord names,
    # immediately left of the first staff. PDF coordinates run bottom-to-top,
    # so sort the five recovered labels from high string to low string, then
    # reverse into the builder's low-to-high tuning convention.
    def tuning_label_for_system(receiver, system)
      zone = lambda do |x, y|
        x.between?(system[:x0] - 35, system[:x0] + 2) &&
          y.between?(system[:bottom] - 8, system[:top] + 12)
      end
      shapes, instances = cluster_glyphs(receiver, zone)
      letters = instances.filter_map do |instance|
        letter = tabl_edit_outline_letter(shapes[instance[:shape]])
        letter && { y: instance[:y], letter: letter }
      end
      return if letters.length < 5

      row_positions = 5.times.map do |index|
        system[:top] - index * (system[:top] - system[:bottom]) / 4.0
      end
      labels = row_positions.filter_map do |row_y|
        candidate = letters.min_by { |item| (item[:y] - row_y).abs }
        candidate[:letter] if (candidate[:y] - row_y).abs <= 5
      end
      return unless labels.length == 5

      tokens = labels.reverse
      [ tokens.first.downcase, *tokens.drop(1).map(&:upcase) ].join
    end

    # Stems hang below the staff from each note to a common base line, and a
    # beam is a thin filled quad lying across the base of the stems it joins.
    # Returns the stems ({ x:, base: }) and beams ({ x0:, x1:, top: }) that
    # sit in the rhythm band under this system.
    def rhythm_marks(receiver, system)
      stems = receiver.rectangles.filter_map do |x0, y0, x1, y1|
        low, high = [ y0, y1 ].minmax
        next unless (x1 - x0).abs <= 1.0 && (high - low) >= 8
        next unless low.between?(system[:bottom] - 35, system[:bottom] - 8)

        # A stem that does not reach the staff is a half note's stub.
        { x: (x0 + x1) / 2.0, base: low, half: high <= system[:bottom] - 8 }
      end

      beams = receiver.subpaths.filter_map do |subpath|
        next unless subpath[:segments].length.between?(3, 5) && subpath[:segments].all? { |s| s[:kind] == :line }

        xs = subpath[:raw].map(&:first)
        ys = subpath[:raw].map(&:last)
        next unless (ys.max - ys.min).between?(0.8, 4.5) && (xs.max - xs.min) >= 3
        next unless ys.max.between?(system[:bottom] - 40, system[:bottom])

        { x0: xs.min, x1: xs.max, top: ys.max }
      end

      { stems: stems, beams: beams }
    end

    # The nearest stem to a note event gives its beam count: the number of
    # beam levels that cross the stem's base. A beam level is one quad, so
    # a partial beam (one side of a stem only) counts too. Nil when no stem
    # is near the event, which leaves the event without rhythm evidence.
    def beam_count_for_event(x, marks)
      stem = marks[:stems].min_by { |candidate| (candidate[:x] - x).abs }
      return if stem.nil? || (stem[:x] - x).abs > 6

      levels = marks[:beams].filter_map do |beam|
        next unless beam[:x0] - 0.5 <= stem[:x] && stem[:x] <= beam[:x1] + 0.5
        next unless beam[:top].between?(stem[:base] - 1.5, stem[:base] + 6)

        beam[:top]
      end
      count = [ levels.sort.chunk_while { |a, b| b - a <= 1.0 }.count, 2 ].min
      # A beamless stub that starts well below the staff is a half note (-1).
      count.zero? && stem[:half] ? -1 : count
    end

    # Assigns onsets for one measure's notes. Beam counts give durations that
    # must fill the bar (the TablEdit beam pass in BeamRhythm). When they
    # cannot, the onsets come from horizontal spacing. Returns which one was used.
    def assign_rhythm(measure_notes, left, right, marks, ticks = PdfRecognizer::MEASURE_TICKS, rests = [])
      rest_events = rests.map do |rest|
        rest = { x: rest, kind: :quarter } unless rest.is_a?(Hash)
        { x: rest[:x], notes: [], beam_count: rest_beam_count(rest[:kind]) }
      end
      events = (note_events(measure_notes) + rest_events).sort_by { |event| event[:x] }
      events.each do |event|
        event[:beam_count] ||= beam_count_for_event(event[:x], marks) unless event[:notes].empty?
      end
      triplet = triplet_positions(events, ticks, marks[:triplets] || [])
      if triplet
        events.zip(triplet) { |event, position| event[:notes].each { |note| note[:position] = position } }
        return :beams
      end

      has_fixed_rest = events.any? { |event| event[:beam_count].to_i.negative? }
      known_ticks = events.sum do |event|
        next 0 if event[:beam_count].nil?

        PdfRecognizer::MEASURE_TICKS / 4 / (2.0**event[:beam_count].to_i)
      end
      fixed_rests_overfill = has_fixed_rest && known_ticks > ticks
      # BeamRhythm's recovery pass can shorten un-beamed notes to make an
      # overfull bar fit. It cannot keep a negative rest count fixed, so leave
      # mixed bars with unknown note values to spacing inference instead.
      fixed_rests_with_unknown_notes = has_fixed_rest &&
        events.any? { |event| !event[:notes].empty? && event[:beam_count].nil? }
      positions = beam_rhythm_positions(left, right, events, ticks, full_measure: true) unless
        events.all? { |event| event[:beam_count].nil? } || fixed_rests_overfill || fixed_rests_with_unknown_notes
      if positions
        # A whole or half rest is a fixed span, which gives a whole-number onset.
        events.zip(positions.map(&:to_i)) { |event, position| event[:notes].each { |note| note[:position] = position } }
        return :beams
      end

      spacing_rhythm(events, ticks)
      :spacing
    end

    METER_TICKS = [ 1024, 768, 512 ].freeze

    # A printed "3" under a group of notes is a triplet bracket: the group's
    # notes take two thirds of their written value. Returns the x spans of the
    # groups, each the extent of the beams that cross the "3" (or a few points
    # either side when the group has no beam).
    def triplet_spans(receiver, system, marks)
      band = ->(x, y) { x.between?(system[:x0], system[:x1]) && y.between?(system[:bottom] - 40, system[:bottom] - 18) }
      shapes, instances = cluster_glyphs(receiver, band)
      instances.filter_map do |instance|
        glyph = shapes[instance[:shape]]
        next unless label_digit(glyph) == 3

        x = instance[:x]
        beams = marks[:beams].select { |beam| beam[:x0] - 0.5 <= x && x <= beam[:x1] + 0.5 }
        beams.empty? ? [ x - 8.0, x + 8.0 ] : [ beams.map { |beam| beam[:x0] }.min, beams.map { |beam| beam[:x1] }.max ]
      end
    end

    # Positions for a bar with a triplet group: the group's events take
    # two thirds of their written durations (a beamed 8th is 128 * 2 / 3).
    # Returns nil unless the durations fill the bar exactly.
    def triplet_positions(events, ticks, spans)
      return if spans.empty?

      in_group = events.map { |event| spans.any? { |a, b| event[:x].between?(a - 1, b + 1) } }
      return unless in_group.any?

      # A triplet bracket covers three notes (or six, for sixteenths); a bracket
      # over any other count is not a triplet.
      runs = in_group.chunk_while { |a, b| a == b }.select { |group| group.first }.map(&:length)
      return unless runs.all? { |length| [ 3, 6 ].include?(length) }

      durations = events.each_with_index.map do |event, index|
        written = Rational(PdfRecognizer::MEASURE_TICKS / 4, 2**(event[:beam_count] || 0))
        in_group[index] ? written * 2 / 3 : written
      end
      return unless durations.sum == ticks

      cursor = Rational(0)
      durations.map do |duration|
        position = cursor.floor
        cursor += duration
        position
      end
    end

    # The bar length of the page: the bar length whose beam durations fill a
    # bar exactly, with every beam count read, in most of the bars that read
    # fully (a 3/4 page fills 768 ticks, a 2/4 page 512). Thin evidence keeps 4/4.
    def page_bar_ticks(receivers, systems)
      printed = printed_meter_ticks(receivers, systems)
      return printed if printed

      counts = Hash.new(0)
      systems.each do |system|
        receiver = receivers.find { |candidate| (recover_staffs(candidate) & [ system ]).any? }
        next if receiver.nil?

        _edges, boundaries = barlines(receiver, system)
        next if boundaries.length < 2

        by_bar, marks, rests = system_events(receiver, system, boundaries)
        by_bar.each do |bar, bar_notes|
          events = note_events(merge_two_digit_frets(bar_notes))
          # Only a bar whose stems and read notes agree is evidence: a stem
          # with no digit (a muted or unread note) shortens the bar's sum.
          stems = marks[:stems].count { |stem| stem[:x].between?(boundaries[bar], boundaries[bar + 1]) }
          next unless events.length == stems

          counts_read = events.map { |event| beam_count_for_event(event[:x], marks) } +
            rests.fetch(bar, []).map { |rest| rest_beam_count(rest[:kind]) }
          next if counts_read.any?(&:nil?)

          raw = counts_read.sum { |count| PdfRecognizer::MEASURE_TICKS / 4 / (2**count) }
          counts[raw] += 1 if METER_TICKS.include?(raw)
        end
      end
      best_ticks, best_count = counts.max_by { |ticks, count| [ count, ticks ] }
      # A bar with a missed digit can read short, so a page is re-metred only
      # when most of its fully read bars agree on the other length.
      return PdfRecognizer::MEASURE_TICKS if best_count.nil? || best_count < 3

      best_count >= 0.7 * counts.values.sum ? best_ticks : PdfRecognizer::MEASURE_TICKS
    end

    # A printed signature is two tall digits stacked just inside the first
    # barline, the numerator above the denominator. When it reads a 4/4, 3/4 or
    # 2/4 it is the page's meter and the beam sums do not vote. Nil when no
    # stacked pair is printed (the sums then decide).
    def printed_meter_ticks(receivers, systems)
      system = systems.first
      receiver = receivers.find { |candidate| (recover_staffs(candidate) & [ system ]).any? }
      return if receiver.nil?

      _edges, boundaries = barlines(receiver, system)
      return if boundaries.length < 2

      band = lambda do |x, y|
        x.between?(boundaries.first + 1, boundaries.first + 45) && y.between?(system[:bottom] - 6, system[:top] + 25)
      end
      shapes, instances = cluster_glyphs(receiver, band)
      tall = instances.select { |instance| (ys = shapes[instance[:shape]].flatten(1).map(&:last)).max - ys.min >= 12.0 }
      tall.sort_by { |instance| -instance[:y] }.each_cons(2) do |upper, lower|
        next unless (upper[:x] - lower[:x]).abs <= 3.0 && (upper[:y] - lower[:y]).between?(10.0, 22.0)

        numerator = label_digit(shapes[upper[:shape]])
        denominator = label_digit(shapes[lower[:shape]])
        ticks = { 4 => 1024, 3 => 768, 2 => 512 }[numerator] if denominator == 4
        return ticks if ticks
      end
      nil
    end

    def meter_for_ticks(ticks)
      { numerator: { 512 => 2, 768 => 3 }.fetch(ticks, 4), denominator: 4 }
    end

    # Estimates durations for a 4/4 measure's notes: a mix of quarter,
    # eighth, and sixteenth notes that fills the measure, with sixteenth
    # pairs placed at the tightest horizontal gaps and the longer values at
    # the start of the phrase. Positions are 16th-note slots times 64 ticks
    # (1024 per measure).
    def spacing_rhythm(events, ticks = PdfRecognizer::MEASURE_TICKS)
      count = events.length
      quarters = count < 8 ? (16 - count) / 3 : 0
      eighths = 16 - count - 3 * quarters
      sixteenths = count - eighths - quarters
      sixteenths = 0 if sixteenths.negative?
      eighths = count - quarters if eighths.negative?

      quarter_events = events.first([ quarters, count ].min)
      gaps = events.each_cons(2).map { |a, b| [ b[:x] - a[:x], a ] }
      sixteenth_starts = gaps.sort_by { |gap, _| gap }
        .map { |_, event| event }
        .reject { |event| quarter_events.include?(event) }
        .first(sixteenths)

      slot = 0 # sixteenth-note slot; one quarter = 4 slots = 256 ticks
      events.each do |event|
        event[:notes].each { |note| note[:position] = slot * 64 * ticks / PdfRecognizer::MEASURE_TICKS }
        slot += 4 if quarter_events.include?(event)
        slot += 1 if sixteenth_starts.include?(event)
        slot += 2 unless quarter_events.include?(event) || sixteenth_starts.include?(event)
      end
    end

    def note_events(notes)
      events = notes.sort_by { |note| [ note[:x], note[:string] ] }.each_with_object([]) do |note, grouped|
        gap = grouped.last && (note[:x] - grouped.last[:x]).abs
        # Digits at the same x are one event. Digits on different strings a
        # point or two apart are one chord whose upper digit is drawn offset
        # (a 2 over a 1); two notes on one string never share an event.
        chord_offset = gap && gap <= 2.5 && grouped.last[:notes].none? { |other| other[:string] == note[:string] }
        if grouped.last && (gap <= 1.0 || chord_offset)
          grouped.last[:notes] << note
        else
          grouped << { x: note[:x], notes: [ note ] }
        end
      end
      index = 0
      while index < events.length - 1
        if offset_chord_event?(events[index], events[index + 1])
          events[index + 1][:notes].concat(events[index][:notes])
          events.delete_at(index)
          index += 1
        else
          index += 1
        end
      end
      events
    end

    # Some upper-string glyphs in this vector export are horizontally offset
    # from the lower-string glyphs of the same chord. They are still one
    # rhythmic event when they are close and the upper group is exclusively
    # on the top string. Same-string notes and ordinary sequential notes stay
    # separate.
    def offset_chord_event?(upper, lower)
      gap = lower[:x] - upper[:x]
      return false unless gap.positive? && gap <= 10.0

      upper_strings = upper[:notes].map { |note| note[:string] }
      lower_strings = lower[:notes].map { |note| note[:string] }
      upper_strings == [ 0 ] && (upper_strings & lower_strings).empty?
    end

    def ties_for_system(receiver, system, notes, ties)
      arcs = receiver.curve_boxes.select do |box|
        box[:width].between?(6, 40) && box[:height].between?(3, 14) &&
          ((box[:y] > system[:top] + 2 && box[:y] <= system[:top] + 26) ||
            (box[:y] < system[:bottom] - 2 && box[:y] >= system[:bottom] - 26))
      end
      arcs.each do |arc|
        left = arc[:x] - arc[:width] / 2.0
        right = arc[:x] + arc[:width] / 2.0
        nearby = notes.select { |note| note[:x] && note[:x].between?(left - 10, right + 10) }
        nearby.group_by { |note| note[:string] }.each do |string, string_notes|
          # A curve can overlap several digits at one rhythmic position. A
          # tie must connect two different note onsets; pairing equal x
          # coordinates creates a MusicXML self-tie, which makes alphaTab
          # recurse forever while resolving the tie destination.
          pair = string_notes.sort_by { |note| note[:x] }.each_cons(2).find do |first, second|
            second[:x] > first[:x] + 0.5
          end
          next unless pair

          first, second = pair
          ties << { measure: first[:measure], position: first[:position], string: string, type: "start" }
          ties << { measure: second[:measure], position: second[:position], string: string, type: "stop" }
        end
      end
    end

    def chords_for_system(receiver, system, measure_of, chords)
      in_zone = lambda do |x, y|
        x.between?(system[:x0] - 10, system[:x1] + 10) && y.between?(system[:top] + 24, system[:top] + 40)
      end
      shapes, instances = cluster_glyphs(receiver, in_zone)
      prefetch_shape_reads(
        instances.map { |instance| shapes[instance[:shape]] }.reject { |glyph| tabl_edit_outline_letter(glyph) },
        CHORD_WHITELIST
      )
      letters = instances.filter_map do |instance|
        name = tabl_edit_outline_letter(shapes[instance[:shape]]) || ocr_shape(shapes[instance[:shape]], CHORD_WHITELIST)
        next if name.nil? || name.empty?

        instance.merge(name: name)
      end.sort_by { |instance| [ instance[:x], instance[:y] ] }
      chord_groups = letters.each_with_object([]) do |letter, groups|
        if groups.last && (letter[:x] - groups.last.last[:x]).abs <= 15 &&
            (letter[:y] - groups.last.last[:y]).abs <= 3
          groups.last << letter
        else
          groups << [ letter ]
        end
      end
      chord_groups.each do |group|
        name = group.map { |letter| letter[:name] }.join
        next unless name.match?(/\A[A-G](?:m|maj|min|dim|aug|sus\d*)?\z/)

        measure = measure_of.call(group.first[:x])
        next if measure.nil?

        chords << { measure: measure, position: 0, name: name }
      end
    end

    def fingerings_for_system(receiver, system, measure_of, notes, fingerings)
      in_zone = lambda do |x, y|
        x.between?(system[:x0] - 10, system[:x1] + 10) &&
          y.between?(system[:bottom] - 60, system[:bottom] - 25)
      end
      shapes, instances = cluster_glyphs(receiver, in_zone)
      instances.each do |instance|
        value = tabl_edit_outline_right_hand_fingering(shapes[instance[:shape]])
        next if value.nil?

        measure = measure_of.call(instance[:x])
        next if measure.nil?

        measure_notes = notes.select { |note| note[:measure] == measure }
        nearest = measure_notes.min_by { |note| [ (note[:x] - instance[:x]).abs, note[:string] ] }
        next if nearest.nil? || (nearest[:x] - instance[:x]).abs > 8

        fingerings << {
          measure: measure,
          position: nearest[:position],
          string: nearest[:string],
          value: value
        }
      end
    end

    def strums_for_system(receiver, system, measure_of, notes, strums)
      arrowheads = receiver.subpaths.filter_map do |subpath|
        points = flatten_subpath(subpath)
        xs = points.map(&:first)
        ys = points.map(&:last)
        width = xs.max - xs.min
        height = ys.max - ys.min
        next unless width.between?(3.5, 5.5) && height.between?(6.0, 9.0)
        next unless ys.min >= system[:top] - 8 && ys.max <= system[:top] + 15

        direction = arrowhead_direction([ points ])
        next unless direction

        { x: xs.sum / xs.length, direction: direction }
      end

      arrowheads.each do |arrow|
        measure = measure_of.call(arrow[:x])
        next if measure.nil?

        measure_notes = notes.select { |note| note[:measure] == measure }
        # TablEdit places the arrow stem at the left edge of a stacked event,
        # so the affected note group is sometimes 8–10 points to its right.
        # Prefer that forward event over the preceding melody note.
        nearest = measure_notes.select { |note| note[:x] >= arrow[:x] }
          .min_by { |note| [ note[:x] - arrow[:x], note[:string] ] }
        nearest ||= measure_notes.min_by { |note| [ (note[:x] - arrow[:x]).abs, note[:string] ] }
        next if nearest.nil? || (nearest[:x] - arrow[:x]).abs > 15

        marker = {
          measure: measure,
          position: nearest[:position],
          string: nearest[:string],
          direction: arrow[:direction]
        }
        strums << marker unless strums.include?(marker)
      end
    end

    # A slide-in printed immediately before a fret is a single diagonal
    # stroke rather than a start/stop span. Preserve it as a visible marker;
    # there is no source note to use as the beginning of a native slide.
    def slide_ins_for_system(receiver, system, measure_of, notes, techniques)
      strokes = receiver.subpaths.filter_map do |subpath|
        points = flatten_subpath(subpath)
        next unless points.length == 2

        xs = points.map(&:first)
        ys = points.map(&:last)
        width = xs.max - xs.min
        height = ys.max - ys.min
        next unless width.between?(6.0, 12.0) && height.between?(4.0, 10.0)
        next unless (height.to_f / width).between?(0.5, 1.4)
        next unless ys.min >= system[:top] - 18 && ys.max <= system[:top] + 2
        next unless xs.min >= system[:x0] - 5 && xs.max <= system[:x1] + 5

        { right: xs.max, center: xs.sum / xs.length }
      end

      strokes.each do |stroke|
        measure = measure_of.call(stroke[:center])
        next if measure.nil?

        nearest = notes.select { |note| note[:measure] == measure && note[:x] >= stroke[:right] }
          .min_by { |note| [ note[:x] - stroke[:right], note[:string] ] }
        next if nearest.nil? || (nearest[:x] - stroke[:right]) > 15

        marker = {
          measure: measure,
          position: nearest[:position],
          string: nearest[:string],
          type: "slide-in",
          label: "/"
        }
        techniques << marker unless techniques.include?(marker)
      end
    end

    def arrowhead_direction(glyph)
      points = glyph.flatten(1)
      return if points.length != 4

      xs = points.map(&:first)
      ys = points.map(&:last)
      return unless (xs.max - xs.min).between?(3.5, 5.5) && (ys.max - ys.min).between?(6.0, 9.0)

      # The printed up-arrow is a triangle: two base corners at the lower
      # PDF y and one apex at the higher y. Supporting the inverse shape as
      # well keeps this marker useful for PDFs that print down arrows.
      low = ys.count { |y| (y - ys.min).abs <= 0.75 }
      high = ys.count { |y| (y - ys.max).abs <= 0.75 }
      return "up" if low >= 2 && high == 1
      return "down" if high >= 2 && low == 1

      nil
    end

    def tabl_edit_outline_letter(glyph)
      point_count = glyph.flatten(1).length
      case point_count
      when 295..315 then "C"
      when 318..335 then "m"
      when 355..375 then "F"
      when 380..392 then "D"
      when 393..405 then "G"
      end
    end

    def techniques_for_system(receiver, system, measure_of, notes, techniques)
      in_zone = lambda do |x, y|
        x.between?(system[:x0] - 10, system[:x1] + 10) && y.between?(system[:top] + 10, system[:top] + 23)
      end
      shapes, instances = cluster_glyphs(receiver, in_zone)
      instances = instances.select { |instance| instance[:y] <= system[:top] + 15.5 }
      prefetch_shape_reads(
        instances.map { |instance| shapes[instance[:shape]] }.reject { |glyph| tabl_edit_outline_technique(glyph) },
        "PH"
      )
      instances.each do |instance|
        mark = tabl_edit_outline_technique(shapes[instance[:shape]]) || ocr_shape(shapes[instance[:shape]], "PH")
        next if mark.nil?

        measure = measure_of.call(instance[:x])
        next if measure.nil?

        string = system[:lines].index(system[:lines].min_by { |y| (y - (instance[:y] - 14)).abs })
        measure_notes = notes.select { |note| note[:measure] == measure }
        nearest = measure_notes.select { |note| note[:string] == string }
                              .min_by { |note| (note[:x] - instance[:x]).abs }
        # These marks share a fixed print baseline above the staff rather than
        # sitting over the affected string. If the inferred line has no note,
        # use the nearest event in the same measure, but keep the association
        # local so unrelated labels cannot become techniques.
        if nearest.nil? || (nearest[:x] - instance[:x]).abs > 15
          nearest = measure_notes.min_by { |note| (note[:x] - instance[:x]).abs }
        end
        next if nearest.nil?
        next if (nearest[:x] - instance[:x]).abs > 15

        techniques << {
          measure: measure,
          position: nearest[:position],
          string: nearest[:string],
          type: mark == "H" ? "hammer-on" : "pull-off",
          label: mark
        }
      end
    end

    def tabl_edit_outline_technique(glyph)
      point_count = glyph.flatten(1).length
      return "H" if point_count.between?(340, 370)
      return "P" if point_count.between?(180, 205)

      nil
    end

    def tabl_edit_outline_right_hand_fingering(glyph)
      points = glyph.flatten(1)
      return if points.empty?

      xs = points.map(&:first)
      ys = points.map(&:last)
      width = xs.max - xs.min
      height = ys.max - ys.min
      return "m" if points.length.between?(520, 580) && width.between?(6.5, 7.8) && height.between?(4.3, 5.5)
      return "t" if points.length.between?(340, 410) && width.between?(2.5, 3.5) && height.between?(5.5, 7.0)

      nil
    end
  end
end
