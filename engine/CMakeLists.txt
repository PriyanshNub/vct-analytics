cmake_minimum_required(VERSION 3.16)
project(vct_glicko_engine CXX)

set(CMAKE_CXX_STANDARD 20)  # libpqxx 8.x uses std::ranges / concepts
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

find_package(PkgConfig QUIET)
find_package(libpqxx CONFIG QUIET)

add_executable(glicko_engine
  src/main.cpp
  src/Glicko2.cpp
  src/Database.cpp
)

if(libpqxx_FOUND)
  target_link_libraries(glicko_engine PRIVATE libpqxx::pqxx)
else()
  # Fall back to Homebrew's plain (non-CMake-config) install layout.
  execute_process(COMMAND brew --prefix libpqxx OUTPUT_VARIABLE LIBPQXX_PREFIX OUTPUT_STRIP_TRAILING_WHITESPACE)
  execute_process(COMMAND brew --prefix libpq OUTPUT_VARIABLE LIBPQ_PREFIX OUTPUT_STRIP_TRAILING_WHITESPACE)
  target_include_directories(glicko_engine PRIVATE ${LIBPQXX_PREFIX}/include ${LIBPQ_PREFIX}/include)
  target_link_directories(glicko_engine PRIVATE ${LIBPQXX_PREFIX}/lib ${LIBPQ_PREFIX}/lib)
  target_link_libraries(glicko_engine PRIVATE pqxx pq)
endif()
